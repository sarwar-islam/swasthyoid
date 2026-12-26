"""A prescription read whole on this server (DECISIONS Q5b), through the real worker, database and OCR child process, with the
fake Orus runner. A second reading by a fake cloud reader is compared with it. Synthetic only."""
import io

import pytest
from PIL import Image

from swasthyoid.capture import extraction, reading
from swasthyoid.capture.gemini import ProviderError
from swasthyoid.tests.adapters.test_ocr_conformance import CHILD, c  # noqa: F401
from swasthyoid.tests.test_extraction_integration import JPEG, V1, patient, prod, upload  # noqa: F401

LINES = ["ডা. নমুনা চিকিৎসক", "তারিখ: ১২/১১/২০২৬", "Rx", "Tab. Synthol 50 mg", "১+০+১ খাবারের পরে ৭ দিন", "Cap. Madeup 20 mg",
         "১+০+০ ১৪ দিন", "উপদেশ: পানি খাবেন"]


@pytest.fixture
def orus(c, monkeypatch):  # noqa: F811
    monkeypatch.setenv("OCR_ADAPTER", "swasthyoid.tests.adapters.fake_paddleocr:orus_ocr")
    monkeypatch.delenv("FAKE_PADDLEOCR_MODE", raising=False)
    return c


def cloud(answer=None, error=None, prompts=None):
    calls = []

    def read(pages, prompt, check, tell):
        tell("fake")
        if prompts is not None:
            prompts.append(prompt)
        calls.append({"provider": "fake", "model": "fake-1", "outcome": error.args[0] if error else "ok", "ms": 12})
        if error:
            raise error
        return check(answer), "fake-1", "fake"
    return {"read": read, "calls": calls}


def run(c, conn, doc_id, **options):  # noqa: F811
    assert extraction.run_due(conn, **CHILD, **options) == 1
    assert conn.execute("SELECT status, extraction_error FROM documents WHERE id = %s", [doc_id]).fetchone() == ("needs_review", None)
    return reading.latest(conn, doc_id)


def opt_in(c, conn):  # noqa: F811
    conn.execute("UPDATE patients SET cloud_ai_opt_in = true")


def medicines(got):
    return {i["label"]: i for i in got["reading"]["items"] if i["category"] == "medication"}


def test_without_any_cloud_a_prescription_is_read_whole_and_nothing_leaves_the_server(orus):
    doc_id = upload(orus, orus.headers)
    with orus.connect() as conn:
        got = run(orus, conn, doc_id, reader=cloud({"pages": []}))  # a provider is set up, but the patient did not opt in
        assert conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'cloud_ai.send'").fetchone()[0] == 0
        assert conn.execute("SELECT count(*) FROM events").fetchone()[0] == 0  # nothing is verified yet
    assert got["provider"] == "on_server" and got["model"].startswith("orus-ocr-0.1@") and "second" not in got["reading"]
    first, second = medicines(got).values()
    assert first["attributes"]["frequency"]["original_text"] == "১+০+১" and first["attributes"]["frequency"]["status"] == "present"
    assert second["attributes"]["duration"]["status"] == "ambiguous"  # the OCR was unsure of that line
    assert [line["text"] for line in got["reading"]["lines"]][3] == "Tab. Synthol 500 mg"
    assert got["reading"]["lines"][6]["confidence"] == 0.62
    shown = orus.http.get(f"{V1}/documents/{doc_id}/extraction", headers=orus.headers).json()
    assert shown["reading"]["reading"]["items"] == got["reading"]["items"]


def test_only_a_clean_copy_leaves_and_the_patient_sees_where_it_went(orus):
    doc_id, got = upload(orus, orus.headers), []

    def read(pages, prompt, check, tell):
        tell("openrouter")
        got.append((pages, prompt))
        raise ProviderError("status_503")
    with orus.connect() as conn:
        opt_in(orus, conn)
        run(orus, conn, doc_id, reader={"read": read, "calls": []})
    [(pages, prompt)] = got
    assert prompt == reading.TRANSCRIBE and len(pages) == 1  # fixed words only: no name, phone or Health ID beside the photo
    with Image.open(io.BytesIO(pages[0])) as copy:
        assert not copy.getexif() and "icc_profile" not in copy.info
    assert pages[0] != JPEG  # not the stored original
    [seen] = [h for h in orus.http.get(f"{V1}/me/access-history", headers=orus.headers).json() if h["action"] == "cloud_ai.send"]
    assert (seen["reason"], seen["document_id"], seen["actor_id"]) == ("openrouter", str(doc_id), None)


def test_an_opted_in_patients_second_reading_is_a_transcription_and_a_difference_is_shown_not_settled(orus):
    doc_id, prompts = upload(orus, orus.headers), []
    with orus.connect() as conn:
        opt_in(orus, conn)
        got = run(orus, conn, doc_id, reader=cloud({"pages": [{"page": 1, "lines": LINES}]}, prompts=prompts))
        assert conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'cloud_ai.send'").fetchone()[0] == 1
        assert conn.execute("SELECT provider, model, outcome, ms FROM cloud_ai_calls").fetchall() == [("fake", "fake-1", "ok", 12)]
    assert prompts == [reading.TRANSCRIBE] and got["provider"] == "on_server+fake"
    assert got["reading"]["second"] == {"state": "compared", "differences": 1}
    wrong = medicines(got)["Tab. Synthol 500 mg"]
    assert (wrong["status"], wrong["second"]) == ("conflicting", "Tab. Synthol 50 mg")
    assert "Tab. Synthol 500 mg [the two readings differ] (" in got["reading"]["summary"]["en"]
    assert medicines(got)["Cap. Madeup 20 mg"]["status"] == "present"


def test_when_every_provider_fails_the_own_reading_stays_says_so_and_can_be_asked_again(orus, monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic")
    doc_id = upload(orus, orus.headers)
    with orus.connect() as conn:
        opt_in(orus, conn)
        got = run(orus, conn, doc_id, reader=cloud(error=ProviderError("status_429")))
        assert conn.execute("SELECT outcome FROM cloud_ai_calls").fetchall() == [("status_429",)]
        assert extraction.can_reread(conn, doc_id) is True
    assert got["provider"] == "on_server" and len(medicines(got)) == 2
    assert got["reading"]["second"] == {"state": "failed", "reason": "ProviderError:status_429"}


def test_a_page_our_reader_cannot_read_is_read_by_the_cloud_alone(orus, monkeypatch):
    monkeypatch.setenv("FAKE_PADDLEOCR_MODE", "empty")
    doc_id = upload(orus, orus.headers)
    with orus.connect() as conn:
        opt_in(orus, conn)
        got = run(orus, conn, doc_id, reader=cloud({"pages": [{"page": 1, "lines": LINES}]}))
    assert got["provider"] == "fake" and set(medicines(got)) == {"Tab. Synthol 50 mg", "Cap. Madeup 20 mg"}


def test_words_that_fit_no_rule_are_sorted_by_the_ai_that_read_them_and_its_own_additions_are_marked(orus, monkeypatch):
    """DECISIONS Q5c: seen live 2026-12-24, where such a page ended as an empty form."""
    monkeypatch.setenv("FAKE_PADDLEOCR_MODE", "empty")
    doc_id, prompts = upload(orus, orus.headers), []
    copied = {"pages": [{"page": 1, "lines": ["Synthol 500", "sokale rate 5 din"]}]}
    item = {"category": "medication", "label": "Synthol 500", "original_text": "Synthol 500", "status": "present", "source": {"page": 1},
            "attributes": {"frequency": {"original_text": "sokale rate", "status": "present"}, "duration": {"original_text": "7 din", "status": "present"}}}
    answers = {reading.TRANSCRIBE: copied, reading.PROMPT: {"items": [item], "summary": None}}
    sorter = {"calls": [], "read": lambda pages, prompt, check, tell: (tell("fake"), prompts.append(prompt), (check(answers[prompt]), "fake-1", "fake"))[2]}
    with orus.connect() as conn:
        opt_in(orus, conn)
        got = run(orus, conn, doc_id, reader=sorter)
        assert conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'cloud_ai.send'").fetchone()[0] == 2  # every send
    assert prompts == [reading.TRANSCRIBE, reading.PROMPT]
    med = medicines(got)["Synthol 500"]
    assert med["attributes"]["frequency"]["status"] == "present" and med["attributes"]["duration"]["status"] == "ambiguous"  # 7 was not copied
    assert [line["text"] for line in got["reading"]["lines"]] == ["Synthol 500", "sokale rate 5 din"]
    text = orus.http.get(f"{V1}/documents/{doc_id}/extraction", headers=orus.headers).json()["text"]["en"]
    assert "1. Synthol 500\n- How often: sokale rate\n- How long: 7 din [Unclear]" in text


def test_what_was_copied_is_still_shown_when_the_sorting_fails(orus, monkeypatch):
    monkeypatch.setenv("FAKE_PADDLEOCR_MODE", "empty")
    doc_id = upload(orus, orus.headers)
    answers = {reading.TRANSCRIBE: {"pages": [{"page": 1, "lines": ["Synthol 500", "sokale rate 5 din"]}]}, reading.PROMPT: "no json"}
    with orus.connect() as conn:
        opt_in(orus, conn)
        run(orus, conn, doc_id, reader={"calls": [], "read": lambda pages, prompt, check, tell: (tell("fake"), (check(answers[prompt]), "fake-1", "fake"))[1]})
    text = orus.http.get(f"{V1}/documents/{doc_id}/extraction", headers=orus.headers).json()["text"]["en"]
    assert text == "Additional Notes\nSynthol 500\nsokale rate 5 din"


def test_with_no_reading_at_all_the_patient_types_it(orus, monkeypatch):
    monkeypatch.setenv("FAKE_PADDLEOCR_MODE", "empty")
    doc_id = upload(orus, orus.headers)
    with orus.connect() as conn:
        assert run(orus, conn, doc_id) is None
        assert extraction.latest(conn, doc_id)["fields"]["medications"] == []


def test_a_fault_in_putting_lines_into_items_never_fails_the_document(orus, monkeypatch):
    monkeypatch.setattr(extraction.structuring, "structure", lambda *_: 1 / 0)
    doc_id = upload(orus, orus.headers)
    with orus.connect() as conn:
        assert run(orus, conn, doc_id) is None


@pytest.mark.parametrize("doc_type, second, engine", [
    ("prescription", "orus_ocr", "orus-ocr"), ("lab_report", "orus_ocr", "paddleocr-en"),
    ("prescription", "no_such_factory", "paddleocr-en")])  # the second adapter is unavailable: the ordinary one reads
def test_a_second_adapter_reads_the_prescriptions_only(c, monkeypatch, doc_type, second, engine):  # noqa: F811
    fake = "swasthyoid.tests.adapters.fake_paddleocr:"
    monkeypatch.setenv("OCR_ADAPTER", fake + "paddleocr_en")
    monkeypatch.setenv("OCR_ADAPTER_PRESCRIPTION", fake + second)
    monkeypatch.delenv("FAKE_PADDLEOCR_MODE", raising=False)
    r = c.http.post(f"{V1}/documents", headers=c.headers, data={"doc_type": doc_type}, files=[("images", ("p.jpg", JPEG, "image/jpeg"))])
    with c.connect() as conn:
        got = run(c, conn, r.json()["id"])
        assert conn.execute("SELECT engine_id FROM extractions").fetchall() == [(engine,)]
    assert (got is not None) == (engine == "orus-ocr")
