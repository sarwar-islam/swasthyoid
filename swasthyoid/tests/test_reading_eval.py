"""Step 6 of docs/PRESCRIPTION_READING_PLAN.md: the reading evaluation scores accuracy, missing-information handling and
false inference, not whether the API answered. Fake readers only; nothing leaves the machine."""
import json

import httpx
import pytest

from swasthyoid.capture import reading
from swasthyoid.tests.evaluation import reading_eval as ev


def perfect_reader(case):
    """Answers exactly the expected items: what a flawless model would return."""
    def read(pages, prompt):
        assert prompt == reading.PROMPT and len(pages) == len(case["pages"])
        return {"summary": None, "items": case["expected"]}, "fake/perfect"
    return read


def test_the_synthetic_set_covers_the_formats_and_is_deterministic():
    cases = ev.synthetic_cases()
    assert {c["id"] for c in cases} == {"medicines_only", "symptoms_diagnosis", "dose_no_duration", "instructions",
                                        "advice_followup", "quantity", "sparse"}
    assert [c["pages"] for c in ev.synthetic_cases()] == [c["pages"] for c in cases]  # same bytes every run
    sparse = next(c for c in cases if c["id"] == "sparse")
    assert all(a["status"] == "not_mentioned" for a in sparse["expected"][1]["attributes"].values())


def test_a_perfect_reading_scores_full_marks():
    case = ev.synthetic_cases()[1]
    got = reading.validate(perfect_reader(case)(case["pages"], reading.PROMPT)[0], pages=1)
    s = ev.score(case, got)
    assert (s["precision"], s["recall"], s["missing_accuracy"], s["false_inference"]) == (1.0, 1.0, 1.0, 0)


def test_an_invented_dose_and_a_missed_item_are_counted():
    case = next(c for c in ev.synthetic_cases() if c["id"] == "dose_no_duration")
    items = json.loads(json.dumps(case["expected"]))
    items[1]["attributes"]["duration"] = {"original_text": "7 days", "normalized": None, "status": "present"}  # not written
    got = reading.validate({"items": items[1:]}, pages=1)  # the date item is missed
    s = ev.score(case, got)
    assert s["false_inference"] == 1 and s["missing_accuracy"] < 1.0 and s["recall"] < 1.0 and s["precision"] == 1.0


def test_an_item_that_is_not_on_the_page_lowers_precision_and_is_a_false_inference():
    case = ev.synthetic_cases()[0]
    extra = {"category": "diagnosis", "label": "Diagnosis", "original_text": "SYNTH invented disease", "status": "present",
             "source": {"page": 1}}
    got = reading.validate({"items": case["expected"] + [extra]}, pages=1)
    s = ev.score(case, got)
    assert s["precision"] < 1.0 and s["false_inference"] == 1 and s["recall"] == 1.0


def test_the_run_uses_the_reader_and_reports_numbers_only(capsys):
    cases = ev.synthetic_cases()
    report = ev.run(cases, {"name": "fake", "model": "fake/perfect", "read": lambda pages, prompt: (
        {"items": next(c for c in cases if c["pages"] == pages)["expected"], "summary": None}, "fake/perfect")})
    assert report["total"]["recall"] == 1.0 and report["total"]["false_inference"] == 0
    ev.print_report(report)
    out = capsys.readouterr().out
    assert "medicines_only" in out and "SYNTH-DRUG" not in out  # case ids and numbers, never document text


def test_a_failed_call_is_scored_as_nothing_read():
    def read(pages, prompt):
        raise ConnectionError("provider down")
    report = ev.run(ev.synthetic_cases()[:1], {"name": "fake", "model": "m", "read": read})
    assert report["cases"][0]["error"] == "ConnectionError" and report["cases"][0]["recall"] == 0.0


def test_owner_cases_load_from_a_folder(tmp_path):
    (tmp_path / "rx1.jpg").write_bytes(ev.synthetic_cases()[0]["pages"][0])
    (tmp_path / "rx1.json").write_text(json.dumps({"pages": ["rx1.jpg"], "written_text": "SYNTH",
                                                   "expected": [{"category": "date", "original_text": "SYNTH"}]}))
    (cases,) = ev.load_cases(tmp_path)
    assert cases["id"] == "rx1" and len(cases["pages"]) == 1
    (tmp_path / "bad.json").write_text(json.dumps({"pages": ["missing.jpg"]}))
    with pytest.raises(ValueError):
        ev.load_cases(tmp_path)


def test_a_misread_number_in_how_to_take_a_medicine_is_scored():
    """Live test 2026-12-18: "০৭ দিন" was read as "০৯ দিন" and "৩ বার" as "০ বার"; which slot holds the text is not scored here."""
    expected = [ev._med("SYNTH-DRUG-001", dose="২ চামচ", frequency="৩ বার", duration="০৭ দিন"),
                ev._med("SYNTH-DRUG-002", dose="১+০+১", duration="চলবে")]
    case = {"written_text": "", "expected": expected}
    def share(items):
        return ev.score(case, reading.validate({"items": items}, pages=1))["numbers"]
    one_slot = ev._med("SYNTH-DRUG-001", frequency="2 চামচ x 3 বার", duration="7 দিন")
    wrong = ev._med("SYNTH-DRUG-001", dose="২ চামচ", frequency="০ বার", duration="০৯ দিন")
    short = [{**e, "original_text": e["label"]} for e in expected]
    case["expected"] = short
    assert share([{**one_slot, "original_text": "SYNTH-DRUG-001"}, short[1]]) == 1.0
    assert share([{**wrong, "original_text": "SYNTH-DRUG-001"}, short[1]]) == pytest.approx(1 / 3)
    assert share([short[1]]) == pytest.approx(1 / 3)  # a medicine not read at all counts as wrong


def test_models_are_compared_one_at_a_time_without_fallbacks(monkeypatch, capsys):
    monkeypatch.setenv("OPENROUTER_API_KEY", "synthetic-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "other/model:free")  # must not replace the model under test
    asked = []
    def send(self, request, **kwargs):
        body = json.loads(request.content)
        asked.append((body["model"], body.get("models"), body.get("reasoning")))
        return httpx.Response(429, json={"error": {"message": "busy"}}, request=request)
    monkeypatch.setattr(httpx.Client, "send", send)
    assert ev.main(["--models", "a/one:free,b/two:free", "--repeat", "2"]) == 0
    n = 2 * len(ev.synthetic_cases())
    assert asked == [("a/one:free", None, None)] * n + [("b/two:free", None, None)] * n
    out = capsys.readouterr().out
    asked.clear()
    assert ev.main(["--models", "a/one:free", "--no-reasoning"]) == 0
    assert asked == [("a/one:free", None, {"enabled": False})] * len(ev.synthetic_cases())
    assert "reasoning=off" in capsys.readouterr().out
    assert "status_429" in out and "a/one:free" in out and "synthetic-key" not in out


def test_only_free_models_can_be_compared(monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "synthetic-key")
    with pytest.raises(SystemExit):
        ev.main(["--models", "a/paid"])
