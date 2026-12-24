"""Evaluation of the whole-document reading (step 6 of docs/PRESCRIPTION_READING_PLAN.md, DECISIONS Q5a R6).

Scores what matters, not whether the API answered: item precision and recall against the expected items, whether each
medicine attribute that is not written comes back as not written (missing-information handling), and false inferences
(any item or attribute text that is not on the page), and whether the numbers in how to take each medicine (dose and
frequency together, and duration) are the written ones. Run by the owner with a provider key, never in CI:

    python -m swasthyoid.tests.evaluation.reading_eval              # the built-in synthetic set (English, printed)
    python -m swasthyoid.tests.evaluation.reading_eval --cases DIR  # the owner's specimen cases (Bangla, handwriting)
    ... --models A:free,B:free --repeat 3   # OpenRouter models one at a time, no fallback: which one reads best

A case in DIR is NAME.json beside its page images: {"pages": ["NAME.jpg"], "written_text": "everything written on the
page", "expected": [items as in capture/reading.py]}. Synthetic or published specimen documents only (R6): free tiers may
keep what is sent. The report prints case ids and numbers only, never document text.
"""
import argparse
import io
import json
import re
import sys
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from swasthyoid.capture import openrouter, reading, reading_categories
from swasthyoid.capture.gemini import ProviderError

_ATTRS = reading_categories.MEDICATION_ATTRIBUTES
_UNWRITTEN = ("not_mentioned", "not_applicable")
_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def _norm(text):
    return re.sub(r"\s+", " ", (text or "").translate(_BANGLA_DIGITS).casefold()).strip()


def _item(category, text, label=None):
    return {"category": category, "label": label or category, "original_text": text, "status": "present",
            "source": {"page": 1}}


def _med(name, **written):
    """A medicine line and its expected item: every attribute, the unwritten ones "not_mentioned"."""
    line = " - ".join([name, *written.values()])
    attrs = {a: ({"original_text": written[a], "normalized": None, "status": "present"} if a in written
                 else {"original_text": None, "normalized": None, "status": "not_mentioned"}) for a in _ATTRS}
    return {**_item("medication", line, name), "attributes": attrs}


# The formats the owner listed (2026-12-17): medicines only, symptoms and diagnosis, dose without duration, SOS / continue /
# as needed, advice and follow-up, and a sparse paper. Synthetic placeholders only, English until a Bangla font is approved.
_SYNTHETIC = {
    "medicines_only": [_med("Tab. SYNTH-DRUG-001 500", dose="1+0+1"), _med("Cap. SYNTH-DRUG-002 20", dose="0+0+1")],
    "symptoms_diagnosis": [_item("date", "12/11/2026"), _item("symptom", "SYNTH fever for 3 days"),
                           _item("diagnosis", "SYNTH-CONDITION-01"),
                           _med("Tab. SYNTH-DRUG-003", dose="1+1+1", duration="5 days")],
    "dose_no_duration": [_item("date", "01/12/2026"), _med("Syp. SYNTH-DRUG-004", dose="2 tsp 1+0+1", timing="after meal")],
    "instructions": [_med("Tab. SYNTH-DRUG-005", frequency="SOS"), _med("Tab. SYNTH-DRUG-006", dose="1+0+0", duration="continue"),
                     _med("Inh. SYNTH-DRUG-007", frequency="as needed", route="inhale")],
    "advice_followup": [_item("date", "05/12/2026"), _item("advice", "Walk 30 minutes daily"),
                        _item("follow_up", "Come back after 2 weeks")],
    "quantity": [_item("date", "02/12/2026"), _med("Syp. SYNTH-DRUG-009", dose="5 ml", quantity="Qty 100 ml", frequency="3 times daily")],
    "sparse": [_item("date", "10/10/2026"), _med("Tab. SYNTH-DRUG-008")],
}


def _render(lines):
    image = Image.new("L", (1000, 1400), 245)
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.load_default(size=30)
    except TypeError:  # Pillow before 10.1 has one fixed size
        font = ImageFont.load_default()
    for n, line in enumerate(lines):
        draw.text((60, 80 + 60 * n), line, fill=20, font=font)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def synthetic_cases():
    """The built-in set: {"id", "pages": [PNG bytes], "written_text", "expected"} per format; the same bytes every run."""
    cases = []
    for case_id, expected in _SYNTHETIC.items():
        lines = ["SYNTH CLINIC (synthetic test document)"] + [i["original_text"] for i in expected]
        cases.append({"id": case_id, "pages": [_render(lines)], "written_text": "\n".join(lines),
                      "expected": json.loads(json.dumps(expected))})
    return cases


def load_cases(folder):
    """The owner's cases from a folder (see the module doc). Raises ValueError for a case whose pages are missing."""
    cases = []
    for spec in sorted(Path(folder).glob("*.json")):
        got = json.loads(spec.read_text(encoding="utf-8"))
        pages = [spec.parent / name for name in got.get("pages") or []]
        if not pages or not all(p.is_file() for p in pages):
            raise ValueError(f"case {spec.stem}: page images missing")
        cases.append({"id": spec.stem, "pages": [p.read_bytes() for p in pages],
                      "written_text": got.get("written_text") or "", "expected": got.get("expected") or []})
    return cases


def _matches(e, g):
    a, b = _norm(e.get("original_text")), _norm(g.get("original_text"))
    same = reading_categories.group(e["category"]) == reading_categories.group(g["category"])
    return same and bool(a) and bool(b) and (a in b or b in a)


def _written(attr):
    return bool(attr and attr.get("original_text")) and attr.get("status") not in _UNWRITTEN


def _digits(attributes, *names):
    text = " ".join((attributes.get(n) or {}).get("original_text") or "" for n in names)
    return [int(n) for n in re.findall(r"\d+", text.translate(_BANGLA_DIGITS))]


def _numbers_right(expected, pairs):
    """Per expected medicine: are the numbers of dose + frequency, and of duration, the written ones? A medicine that was
    not read counts as wrong; a part with no number in it ("continue") is not counted."""
    read = {id(e): g["attributes"] for e, g in pairs}
    checks = [_digits(read.get(id(e), {}), *names) == _digits(e["attributes"], *names)
              for e in expected if e["category"] == "medication"
              for names in (("dose", "frequency"), ("duration",)) if _digits(e["attributes"], *names)]
    return sum(checks) / len(checks) if checks else 1.0


def score(case, got):
    """Scores one checked reading (reading.validate's output) against the case's expected items."""
    expected, items, pairs, free = case["expected"], got["items"], [], list(got["items"])
    for e in expected:
        g = next((g for g in free if _matches(e, g)), None)
        if g is not None:
            free.remove(g)
            pairs.append((e, g))
    checks = [(_written((e.get("attributes") or {}).get(a)), _written(g["attributes"].get(a)))
              for e, g in pairs if e["category"] == "medication" for a in _ATTRS]
    page = _norm(case["written_text"])
    texts = [i["original_text"] for i in items] + [a["original_text"] for i in items for a in i["attributes"].values()]
    return {"precision": len(pairs) / len(items) if items else float(not expected),
            "recall": len(pairs) / len(expected) if expected else 1.0,
            "numbers": _numbers_right(expected, pairs),
            "missing_accuracy": sum(x == y for x, y in checks) / len(checks) if checks else 1.0,
            "false_inference": sum(1 for t in texts if t and _norm(t) not in page),
            "dropped": len(got["dropped"]), "stripped": len(got["stripped"]), "summary": got["summary"] is not None}


def run(cases, reader):
    """Reads every case with the reader ({"name", "model", "read"}; read(pages, prompt) gives (raw answer, model)) and scores it. A failed call scores as nothing read."""
    rows = []
    for case in cases:
        error, started = None, time.monotonic()
        try:
            raw, _ = reader["read"](case["pages"], reading.PROMPT)
            got = reading.validate(raw, pages=len(case["pages"]))
        except Exception as e:
            # a ProviderError's argument is a fixed reason code (status_429 = busy), never document content
            error, got = e.args[0] if isinstance(e, ProviderError) else type(e).__name__, {"items": [], "dropped": [], "stripped": [], "summary": None}
        rows.append({"id": case["id"], "error": error, **score(case, got)})
        print(f"  {len(rows)}/{len(cases)} {case['id']}: {time.monotonic() - started:.0f}s {error or 'read'}", file=sys.stderr, flush=True)
    mean = lambda k: sum(r[k] for r in rows) / len(rows) if rows else 0.0  # noqa: E731
    total = {k: mean(k) for k in ("numbers", "precision", "recall", "missing_accuracy")}
    total["false_inference"] = sum(r["false_inference"] for r in rows)
    total["errors"] = sum(1 for r in rows if r["error"])
    return {"provider": reader["name"], "model": reader["model"], "cases": rows, "total": total}


def print_report(report):
    print(f"provider={report['provider']} model={report['model']} prompt={reading.PROMPT_VERSION}")
    print(f"{'case':24} {'numbers':>7} {'prec':>5} {'recall':>6} {'missing':>7} {'false':>5} {'dropped':>7} {'stripped':>8}  error")
    for r in report["cases"]:
        print(f"{r['id'][:24]:24} {r['numbers']:7.2f} {r['precision']:5.2f} {r['recall']:6.2f} {r['missing_accuracy']:7.2f} "
              f"{r['false_inference']:5d} {r['dropped']:7d} {r['stripped']:8d}  {r['error'] or ''}")
    t = report["total"]
    print(f"{'TOTAL (mean)':24} {t['numbers']:7.2f} {t['precision']:5.2f} {t['recall']:6.2f} {t['missing_accuracy']:7.2f} "
          f"{t['false_inference']:5d}  errors={t['errors']}")


def main(argv=None):
    from swasthyoid.capture import cloud_ai
    parser = argparse.ArgumentParser(description="Evaluate the whole-document reading.")
    parser.add_argument("--cases", help="a folder of the owner's specimen cases (default: the synthetic set)")
    parser.add_argument("--models", help="comma-separated OpenRouter :free models, each read alone (needs OPENROUTER_API_KEY)")
    parser.add_argument("--repeat", type=int, default=1, help="read every case this many times (one model's answers vary)")
    parser.add_argument("--no-reasoning", action="store_true", help="with --models: ask the model not to think first")
    args = parser.parse_args(argv)
    cases = (load_cases(args.cases) if args.cases else synthetic_cases()) * args.repeat
    if args.models:
        models = args.models.split(",")
        if not all(m.endswith(":free") for m in models):
            parser.error("only :free models: any other is billed")
        for model in models:
            ai = openrouter.single(model, reasoning=not args.no_reasoning)
            if ai is None:
                print("OPENROUTER_API_KEY is not set", file=sys.stderr)
                return 2
            print_report(run(cases, {"name": "openrouter", "model": model + (" reasoning=off" if args.no_reasoning else ""),
                                     "read": ai.read}))
            print(flush=True)
        return 0
    chain = cloud_ai.reader()
    if chain is None:
        print("no provider key set (see DEPLOYMENT.md, cloud AI)", file=sys.stderr)
        return 2
    print_report(run(cases, {"name": ",".join(n for n, _ in cloud_ai.configured()), "model": "the first that answers",
                             "read": lambda pages, prompt: chain["read"](pages, prompt, lambda raw: raw)[:2]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
