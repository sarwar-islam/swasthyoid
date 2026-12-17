"""The dynamic document reading (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md 2.1-2.2): what the validator keeps,
strips and refuses, and how a reading is stored. Synthetic values only."""
import pytest

from swasthyoid.capture import reading, reading_categories
from swasthyoid.tests.authz_matrix.test_caregiver import SCOPES, grant, w  # noqa: F401
from swasthyoid.tests.test_api_m1 import V1, api, login  # noqa: F401
from swasthyoid.tests.test_documents import d, upload  # noqa: F401


def item(**over):
    base = {"category": "medication", "label": "Cap. SYNTH 20", "original_text": "Cap. SYNTH 20 ১+০+১ ০১ মাস",
            "normalized": None, "status": "present", "source": {"page": 1}}
    return {**base, **over}


def check(items, summary=None, pages=1):
    return reading.validate({"items": items, "summary": summary}, pages=pages)


def test_only_what_is_on_the_page_is_kept_and_nothing_is_pre_made():
    got = check([item(category="allergy", label="Allergy", original_text="Allergic to SYNTHCILLIN")])
    assert [i["category"] for i in got["items"]] == ["allergy"]  # no empty medication, diagnosis or date boxes
    assert got["items"][0]["id"] == "i1" and got["version"] == reading.VERSION


def test_a_medicine_keeps_every_attribute_and_an_unwritten_one_is_not_mentioned_never_guessed():
    attrs = {"dose": {"original_text": "১+০+১", "normalized": "1+0+1", "status": "present"},
             "duration": {"original_text": None, "normalized": None, "status": "not_mentioned"}}
    got = check([item(attributes=attrs)])["items"][0]["attributes"]
    assert set(got) == set(reading_categories.MEDICATION_ATTRIBUTES)
    assert got["dose"] == {"original_text": "১+০+১", "normalized": "1+0+1", "status": "present"}
    assert got["frequency"] == got["duration"] == {"original_text": None, "normalized": None, "status": "not_mentioned"}


def test_a_normalized_value_with_a_number_not_on_the_page_is_a_false_inference_and_is_removed():
    attrs = {"dose": {"original_text": "১+০+১", "normalized": "1+1+1", "status": "present"},  # 1+1+1 is not written
             "duration": {"original_text": "০১ মাস", "normalized": "1 month", "status": "present"}}  # 01 is 1: kept
    got = check([item(attributes=attrs, normalized="SYNTH 20 mg")])
    a = got["items"][0]["attributes"]
    assert a["dose"]["normalized"] is None and a["dose"]["original_text"] == "১+০+১"
    assert a["duration"]["normalized"] == "1 month"
    assert got["items"][0]["normalized"] == "SYNTH 20 mg"
    assert {"item": "i1", "path": "attributes.dose.normalized", "reason": "false_inference"} in got["stripped"]


def test_a_date_reordered_by_normalisation_is_not_an_inference():
    got = check([item(category="date", label="Date", original_text="10/05/2018", normalized="2018-05-10")])
    assert got["items"][0]["normalized"] == "2018-05-10"


def test_a_present_attribute_without_text_is_not_mentioned_and_text_with_not_mentioned_is_ambiguous():
    attrs = {"dose": {"original_text": None, "normalized": "1+0+1", "status": "present"},
             "route": {"original_text": "by mouth", "normalized": None, "status": "not_mentioned"}}
    a = check([item(attributes=attrs)])["items"][0]["attributes"]
    assert a["dose"] == {"original_text": None, "normalized": None, "status": "not_mentioned"}
    assert a["route"] == {"original_text": "by mouth", "normalized": None, "status": "ambiguous"}


@pytest.mark.parametrize("bad, reason", [
    (item(original_text=" "), "no_text"),
    (item(status="guessed"), "bad_status"),
    (item(category=""), "no_category"),
    (item(source={"page": 3}), "bad_page"),
    ("not an item", "not_an_object"),
    (item(original_text="x" * 3000), "too_long"),
])
def test_a_bad_item_is_dropped_with_its_reason_and_the_rest_is_kept(bad, reason):
    got = check([bad, item()], pages=2)
    assert len(got["items"]) == 1 and got["dropped"] == [{"index": 0, "reason": reason}]


def test_an_illegible_item_may_have_no_text_but_needs_a_label():
    got = check([item(status="illegible", original_text="", label="Third medicine")])
    assert got["items"][0]["status"] == "illegible" and got["items"][0]["original_text"] == ""


def test_an_unknown_category_is_kept_as_written_and_shown_as_other():
    got = check([item(category="Vaccination Card", label="BCG", original_text="BCG given")])
    assert got["items"][0]["category"] == "vaccination card"
    assert reading_categories.group("vaccination card") == "other"
    assert reading_categories.group("medication") == "medication"


def test_a_single_page_document_needs_no_page_number_but_a_longer_one_does():
    assert check([item(source=None)])["items"][0]["source"] == {"page": 1, "box": None}
    assert check([item(source=None)], pages=2)["dropped"] == [{"index": 0, "reason": "bad_page"}]
    box = check([item(source={"page": 1, "box": [0.1, 0.2, 0.5, 0.3]})])["items"][0]["source"]["box"]
    assert box == [0.1, 0.2, 0.5, 0.3]
    assert check([item(source={"page": 1, "box": [5, 0, 1, 1]})])["items"][0]["source"]["box"] is None


def test_a_summary_with_a_number_that_no_item_has_is_dropped_and_a_supported_one_is_kept():
    items = [item(category="date", label="Date", original_text="10/05/2018")]
    ok = check(items, {"bn": "১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন।", "en": "Prescription of 10/05/2018."})
    assert ok["summary"]["en"] == "Prescription of 10/05/2018."
    bad = check(items, {"bn": "১০/০৫/২০১৮", "en": "Take 500 mg twice daily."})
    assert bad["summary"] is None and {"path": "summary", "reason": "unsupported_number"} in bad["stripped"]


@pytest.mark.parametrize("raw", [None, [], {"items": "x"}, {"items": [], "summary": "text"}])
def test_a_malformed_reading_is_refused_whole(raw):
    with pytest.raises(reading.ReadingInvalid):
        reading.validate(raw, pages=1)


def test_a_reading_is_stored_sealed_append_only_and_read_back(d):  # noqa: F811
    doc_id = upload(d).json()["id"]
    reading.store(d.conn, doc_id, check([item()]), provider="openrouter", model="synthetic/model:free", prompt_version="p1")
    second = check([item(), item(category="advice", label="Advice", original_text="Walk daily")])
    reading.store(d.conn, doc_id, second, provider="openrouter", model="synthetic/model:free", prompt_version="p1")
    row = d.conn.execute("SELECT reading::text, version FROM document_readings WHERE document_id = %s "
                         "ORDER BY version DESC", [doc_id]).fetchone()
    assert "SYNTH" not in row[0] and row[1] == 2  # sealed
    latest = reading.latest(d.conn, doc_id)
    assert (latest["version"], latest["provider"], latest["model"]) == (2, "openrouter", "synthetic/model:free")
    assert len(latest["reading"]["items"]) == 2
    with pytest.raises(Exception):
        d.conn.execute("UPDATE document_readings SET version = 9 WHERE document_id = %s", [doc_id])
