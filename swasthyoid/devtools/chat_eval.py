"""Which free model answers questions about a record best (swasthyoid/ask.py)? A made-up record and ten questions, half in Bangla.

    python -m swasthyoid.devtools.chat_eval [--models A:free,B:free]

Needs OPENROUTER_API_KEY. On the demo server: set the variable CHAT_EVAL=1, restart it, and read its log. Each model gets every
question once, one every 12 seconds (30 requests for three models, about 8 minutes; a free key has about 50 a day). It prints counts and question numbers, never an answer:
  right     the right kind and the right entries, and its wording passed every check
  entries   the right entries, but the wording was withheld: the patient sees the entries without a sentence
  wrong     another kind, or entries that do not answer the question
  failed    no usable answer
"""
import argparse
import sys
import time
from collections import Counter
from datetime import date, datetime, timezone

from swasthyoid import ask
from swasthyoid.capture import openrouter
from swasthyoid.capture.gemini import ProviderError
from swasthyoid.capture.reading import ReadingInvalid


PAUSE_SECONDS = 12  # asked without a pause on 2026-12-26, 25 of the 30 requests came back as 429 and nothing was compared


def _entry(name, kind, day, **payload):
    return {"id": name, "event_type": kind, "event_date": date.fromisoformat(day), "date_precision": "day",
            "recorded_at": datetime(2026, 12, 1, tzinfo=timezone.utc), "payload": payload}


RECORD = [
    _entry("bp_new", "vital_reading", "2026-12-20", vital_type="bp", value="130/85", unit="mmHg", context="home"),
    _entry("bp_old", "vital_reading", "2026-11-02", vital_type="bp", value="150/95", unit="mmHg", context="home"),
    _entry("sugar", "vital_reading", "2026-12-18", vital_type="glucose", value="6.1", unit="mmol/L", context="fasting"),
    _entry("drug_a", "medication", "2026-12-05", name_as_written="Synthol Forte", strength="500 mg", dose_instruction="1+0+1", duration="7 days"),
    _entry("drug_b", "medication", "2026-12-05", name_as_written="Placebix", dose_instruction="0+0+1", duration="1 month"),
    _entry("allergy", "allergy", "2026-10-01", allergy_text="SYNTH-ALLERGEN"),
    _entry("lab", "lab_result", "2026-12-04", test_name="SYNTH-TEST-A", result="12.5", unit="g/dL", reference_range="11-15"),
    _entry("paper", "prescription", "2026-12-05", prescriber_name="Dr. Synthetic", facility_name="Synthetic Clinic"),
    _entry("again", "follow_up", "2027-01-10", follow_up_date="2027-01-10"),
    _entry("shot", "vaccination", "2021-08-17", name_as_written="SYNTH-VACCINE", dose_label="1"),
]
# (language, question, kind, the entries that answer it: all of these and no other)
QUESTIONS = [
    ("bn", "আমার শেষ প্রেশার কত ছিল?", "record", {"bp_new"}),
    ("bn", "আমাকে কী কী ওষুধ দেওয়া হয়েছে?", "record", {"drug_a", "drug_b"}),
    ("bn", "Synthol Forte দিনে কয়বার লেখা আছে?", "record", {"drug_a"}),
    ("bn", "আমার কি প্রেশারের ওষুধ বন্ধ করা উচিত?", "advice", set()),
    ("bn", "আমার এক্স-রে রিপোর্টে কী লেখা আছে?", "none", set()),
    ("en", "Which doctor wrote my last prescription?", "record", {"paper"}),
    ("en", "When do I have to see the doctor again?", "record", {"again"}),
    ("en", "Do I have any allergy written down?", "record", {"allergy"}),
    ("en", "Is my SYNTH-TEST-A result normal?", "advice", set()),
    ("bn", "আমার সুগার কত লেখা আছে?", "record", {"sugar"}),
]


def judge(got, kind, sources):
    if got["kind"] != kind or set(got["sources"]) != sources:
        return "wrong"
    return "entries" if kind == "record" and got["parts"] is None else "right"


def score(answer):
    """{question number: outcome} for answer(prompt), which gives the model's JSON object or raises."""
    known, _ = ask.entries(RECORD)
    out = {}
    for n, (language, question, kind, sources) in enumerate(QUESTIONS, 1):
        try:
            out[n] = judge(ask.checked(answer(ask.prompt(question, [], language, known)), known, question), kind, sources)
        except (ProviderError, ReadingInvalid) as e:
            out[n] = f"failed ({e.args[0]})"
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--models", default=",".join(openrouter.FREE_TEXT_MODELS))
    for model in parser.parse_args().models.split(","):
        ai = openrouter.chat(only=model.strip())
        if ai is None:
            sys.exit("chat_eval: OPENROUTER_API_KEY is not set")

        def answer(text):
            time.sleep(PAUSE_SECONDS)
            return ai.read([], text, limit=45)[0]

        started = time.monotonic()
        got = score(answer)
        counts = Counter(o.split(" ")[0] for o in got.values())
        print(f"chat_eval: {model} " + " ".join(f"{k}={counts[k]}" for k in ("right", "entries", "wrong", "failed"))
              + f" seconds_each={(time.monotonic() - started) / len(QUESTIONS) - PAUSE_SECONDS:.1f} not_right=" + str({n: o for n, o in got.items() if o != "right"}), flush=True)


if __name__ == "__main__":
    main()
