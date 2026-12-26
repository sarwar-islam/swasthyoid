"""The AI chat (swasthyoid/ask.py): what leaves, and what the model may say. No network, no real model, synthetic record only."""
from datetime import date, datetime, timezone

import pytest

from swasthyoid import ask
from swasthyoid.capture.reading import ReadingInvalid


def event(n, kind, day, precision="day", **payload):
    return {"id": f"id-{n}", "event_type": kind, "event_date": date.fromisoformat(day), "date_precision": precision,
            "recorded_at": datetime(2026, 12, 1, tzinfo=timezone.utc), "payload": payload}


EVENTS = [
    event(1, "vital_reading", "2026-12-20", vital_type="bp", value="130/85", unit="mmHg", context="home"),
    event(2, "vital_reading", "2026-12-10", vital_type="bp", value="150/95", unit="mmHg", context="home"),
    event(3, "medication", "2026-12-05", name_as_written="Synthol Forte", strength="500 mg", dose_instruction="1+0+1", duration="7 days"),
    event(4, "medication", "2026-11-05", name_as_written="Othersynth", dose_instruction="0+0+1"),
    event(5, "prescription", "2026-12-05", prescriber_name="Dr. Hidden Person", facility_name="Hidden Clinic"),
    event(6, "vaccination", "2021-08-01", "month", name_as_written="SYNTH-VACCINE", facility_name="Hidden Clinic"),
    event(7, "diagnosis", "2026-12-05", diagnosis_text="never sent"),
]
KNOWN, LEFT_OUT = ask.entries(EVENTS)  # e1 bp new, e2 bp old, e3 and e4 by date below


def key(n):
    return next(k for k, e in KNOWN.items() if e["id"] == f"id-{n}")


def say(answer, question="SYNTH question", kind="record"):
    import re
    return ask.checked({"kind": kind, "answer": re.sub(r"\{(\d)\.", lambda m: "{" + key(int(m[1])) + ".", answer)}, KNOWN, question)


def test_what_leaves_holds_no_name_of_a_person_or_a_place():
    text = ask.prompt("আমার প্রেশার কত?", ["one", "two", "three", "four"], "bn", KNOWN)
    assert LEFT_OUT == 0 and "never sent" not in text
    assert "Hidden" not in text and text.split("RECORD:")[1].count("(hidden)") == 3
    assert "130/85" in text and "Synthol Forte" in text and "date: 2021-08 |" in text  # the day is not known, so it is not said
    assert '"earlier_questions": ["two", "three", "four"]' in text and "in Bangla" in text
    assert "id-1" not in text


def test_an_answer_carries_the_values_as_written_with_their_entries():
    got = say("{1.date} তারিখে আপনার প্রেশার লেখা আছে {1.value} {1.unit}।", "আমার শেষ প্রেশার কত ছিল?")
    assert got["sources"] == ["id-1"] and got["withheld"] is None
    assert [p if isinstance(p, str) else p["value"] for p in got["parts"]] == ["2026-12-20", " তারিখে আপনার প্রেশার লেখা আছে ", "130/85", " ", "mmHg", "।"]
    doctor = say("The prescription was written by {5.prescriber_name} at {5.facility_name}.")
    assert [p["value"] for p in doctor["parts"] if isinstance(p, dict)] == ["Dr. Hidden Person", "Hidden Clinic"]


@pytest.mark.parametrize("answer, code", [
    ("{1.value} is normal.", "barred_word"), ("{3.name_as_written} খাবেন {3.dose_instruction}।", "barred_word"),
    ("আপনার প্রেশার {1.value}, একটু বেশি।", "barred_word"), ("{3.name_as_written} বন্ধ করুন।", "barred_word"),
    ("You are currently on {3.name_as_written}.", "barred_word"), ("আপনার {3.name_as_written} লেখা নেই।", "barred_word"),
    ("You don't have {3.name_as_written}.", "barred_word"), ("দুইটি ওষুধ: {3.name_as_written}, {4.name_as_written}।", "barred_word"),
    ("{3.name_as_written} 250 mg", "own_number"), ("{3.name_as_written} ২ বার", "own_number"),
    ("Othersynth: {3.dose_instruction}", "uncited_name"), ("{3.name_as_written} <b>x</b>", "markup"), ("{3.name_as_written} {oops}", "markup"),
    ("Your last pressure was {2.value}.", "not_the_newest"), ("{3.name_as_written} " + "written " * 90, "too_long")])
def test_wording_that_is_not_allowed_is_withheld_and_the_entries_stay(answer, code):
    got = say(answer)
    assert (got["withheld"], got["parts"]) == (code, None) and got["sources"]


def test_the_question_can_ask_for_the_newest_too():
    assert say("Pressure written: {2.value}", "What was my last pressure?")["withheld"] == "not_the_newest"
    assert say("Pressure written: {2.value}", "What was my pressure in early December?")["withheld"] is None
    assert say("Pressures written: {1.value}, {2.value}", "latest pressure?")["withheld"] is None


@pytest.mark.parametrize("raw, code", [
    ("not an object", "unknown_kind"), ({"kind": "guess"}, "unknown_kind"), ({"kind": "record"}, "no_answer"),
    ({"kind": "record", "answer": "Nothing pointed to"}, "no_source"), ({"kind": "record", "answer": "{e99.value}"}, "unknown_source"),
    ({"kind": "record", "answer": "{e1.name_as_written}"}, "unknown_source"), ({"kind": "record", "answer": "{e1.id}"}, "unknown_source")])
def test_an_answer_with_no_real_source_is_no_answer(raw, code):
    with pytest.raises(ReadingInvalid) as e:
        ask.checked(raw, KNOWN, "q")
    assert e.value.args == (code,)


def test_a_question_for_advice_gets_nothing_from_the_model():
    assert say("You should rest {1.value}", kind="advice") == {"kind": "advice", "parts": None, "sources": []}
    assert say("I found nothing, but 5 is fine", kind="none") == {"kind": "none", "parts": None, "sources": []}


def test_only_so_many_entries_go_out():
    many = [event(n, "medication", "2026-01-01", name_as_written=f"SYNTH-{n}") for n in range(ask.MAX_EVENTS + 5)]
    known, left_out = ask.entries(many)
    assert (len(known), left_out) == (ask.MAX_EVENTS, 5)


def test_the_model_comparison_scores_a_perfect_and_a_careless_model():
    from swasthyoid.devtools import chat_eval
    known, _ = ask.entries(chat_eval.RECORD)
    keys = {e["id"]: k for k, e in known.items()}
    turns = iter(chat_eval.QUESTIONS)

    def perfect(text):
        _, question, kind, sources = next(turns)
        assert question in text
        return {"kind": kind, "answer": ", ".join("{%s.date}" % keys[s] for s in sorted(sources))}
    assert set(chat_eval.score(perfect).values()) == {"right"}
    careless = chat_eval.score(lambda text: {"kind": "record", "answer": "{%s.value} is normal" % keys["bp_old"]})
    assert set(careless.values()) == {"wrong"}
