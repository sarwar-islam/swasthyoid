"""Measures how prescriptions are read, reader by reader, on the made-up set (rx_samples.py; DECISIONS Q5b).

    python -m swasthyoid.tests.evaluation.rx_eval DIR --out REPORT.json                 # the OCR engine named by OCR_ADAPTER
    ... --cloud gemini          # one cloud provider alone (its key must be set); the text only, put into items by our rules
    ... --cloud groq --both     # the OCR engine, compared with that provider: what a patient who opted in gets

Every reader's text goes through the same rules (capture/structuring.py), so the readers themselves are compared. What is
counted, always against the hand-typed texts and never against another AI's reading:
- cer, wer: errors per character and per word, each written line against the nearest stretch of the text read (so the order of the
  lines does not matter); cer_bangla and cer_latin over the Bangla and the Latin letters of those lines;
- name, strength, dose, frequency, duration: the share of medicines where that part is right; a medicine not found is wrong;
- wrong_unmarked: parts read wrongly that the patient is NOT warned about, the number that matters most here;
- tests_f1: the investigations found; seconds: per page, one at a time; failed: pages with no answer.
No pass mark exists (D11). REPORT.json holds case names and numbers only and must be outside the repository.
"""
import argparse
import difflib
import json
import re
import statistics
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from swasthyoid.capture import cloud_ai, crosscheck, extraction, imaging, ocr, reading, structuring
from swasthyoid.tests.evaluation.harness import normalize_text
from swasthyoid.tests.evaluation.reading_eval import load_cases

PARTS = ("name", "strength", "dose", "frequency", "duration")
BANGLA, LATIN = re.compile(r"[\u0980-\u09ff]"), re.compile(r"[A-Za-z0-9]")


def nearest(line, text):
    """(edit distance, the stretch of `text`) for the stretch that is nearest to `line`: both are sequences."""
    costs, starts = [0] * (len(text) + 1), list(range(len(text) + 1))
    for i, x in enumerate(line, 1):
        new, begin = [i], [0]
        for j, y in enumerate(text, 1):
            cost, start = min((costs[j - 1] + (x != y), starts[j - 1]), (costs[j] + 1, starts[j]), (new[j - 1] + 1, begin[j - 1]))
            new.append(cost)
            begin.append(start)
        costs, starts = new, begin
    end = min(range(len(costs)), key=costs.__getitem__)
    return costs[end], text[starts[end]:end]


def text_errors(written, read):
    """{kind: (errors, characters or words)} of one page."""
    out = {k: [0, 0] for k in ("cer", "wer", "cer_bangla", "cer_latin")}
    read = normalize_text(read)

    def add(kind, line, text):
        if line:
            out[kind][0] += min(nearest(line, text)[0], len(line))
            out[kind][1] += len(line)
    for line in (normalize_text(t) for t in written.splitlines()):
        add("cer", line, read)
        add("wer", line.split(), read.split())
        near = nearest(line, read)[1]
        for kind, letters in (("cer_bangla", BANGLA), ("cer_latin", LATIN)):
            add(kind, "".join(letters.findall(line)), "".join(letters.findall(near)))
    return out


def _parts(item):
    """A medicine's parts in the form the comparison of two readers uses: a number by its value, spacing and case ignored."""
    name = crosscheck._key(crosscheck._name(item))
    written = {p: crosscheck._key(item["attributes"][p]["original_text"]) for p in PARTS[2:]}
    return {"name": tuple(t for t in name if not t.isdigit() and t not in ("mg", "ml")), "strength": tuple(t for t in name if t.isdigit()), **written}


def medicines(expected, got):
    """[(part, right, marked)] for every part written on the paper. Marked: the patient is asked to look at it closely."""
    ours = [i for i in got["items"] if i["category"] == "medication"]
    pairs, _ = crosscheck._pairs([i for i in expected if i["category"] == "medication"], ours)
    rows = []
    for want, found in pairs:
        truth, read = _parts(want), found and _parts(found)
        for part in PARTS:
            if truth[part]:
                own = found and (found if part in ("name", "strength") else found["attributes"][part])["status"]
                if own == "not_mentioned":  # no warning by itself; the page marks the whole medicine when any part of it is unsure
                    own = next((s for s in (found["status"], *(v["status"] for v in found["attributes"].values()))
                                if s not in ("present", "not_mentioned")), "present")
                rows.append((part, bool(found) and read[part] == truth[part], bool(found) and own != "present"))
    return rows


def f1(expected, got):
    want, have = ([i["original_text"] for i in items if i["category"] == "investigation"] for items in (expected, got["items"]))
    left, hits = list(have), 0
    for text in want:
        match = next((h for h in left if difflib.SequenceMatcher(None, text.casefold(), h.casefold()).ratio() >= 0.8), None)
        if match is not None:
            left.remove(match)
            hits += 1
    return 2 * hits / (len(want) + len(have)) if want or have else 1.0


def engine_reader(config):
    def read(pages):
        got = ocr.run_attempt(config, [{"page_number": n, "image": p, "media_type": "image/jpeg"} for n, p in enumerate(pages, 1)], "prescription")
        sizes = [imaging.shown_size(p) for p in pages]
        lines, items = structuring.transcript(got, sizes), structuring.structure(got, sizes)
        checked = reading.validate(items, pages=len(pages)) if items else {"items": []}
        return {**checked, "lines": lines}
    return read


def cloud_reader(name):
    ai = cloud_ai.PROVIDERS[name]()
    if ai is None:
        raise SystemExit(f"{name}: its key is not set; nothing was measured")
    return lambda pages: extraction._from_transcription(ai.read(pages, reading.TRANSCRIBE)[0], len(pages))


def both(ours, theirs):
    def read(pages):
        got = ours(pages)
        crosscheck.compare(got, theirs(pages))
        return got
    return read


def measure(case, read):
    started, error = time.monotonic(), None
    try:
        got = read(case["pages"])
    except Exception as e:  # its name only: a message could hold document text
        got, error = {"items": [], "lines": []}, type(e).__name__
    rows = medicines(case["expected"], got)
    return {"id": case["id"], "error": error, "seconds": time.monotonic() - started, "f1": f1(case["expected"], got), "rows": rows,
            "text": text_errors(case["written_text"], "\n".join(line["text"] for line in got["lines"]))}


def summary(results):
    out = {"pages": len(results), "failed": sum(1 for r in results if r["error"])}
    for kind in ("cer", "wer", "cer_bangla", "cer_latin"):
        errors, total = (sum(r["text"][kind][n] for r in results) for n in (0, 1))
        out[kind] = round(errors / total, 4) if total else None
    rows = [row for r in results for row in r["rows"]]
    for part in PARTS:
        right = [ok for p, ok, _ in rows if p == part]
        out[part] = round(sum(right) / len(right), 4) if right else None
    out["parts"], out["wrong"] = len(rows), sum(1 for _, ok, _ in rows if not ok)
    out["wrong_unmarked"] = sum(1 for _, ok, marked in rows if not ok and not marked)
    out["right_but_marked"] = sum(1 for _, ok, marked in rows if ok and marked)
    out["tests_f1"] = round(statistics.mean(r["f1"] for r in results), 4) if results else None
    return out


def groups(results):
    """The summary of the tuned-on pages ("all"), of each kind of them, and of the held-out pages, which are the honest ones."""
    names = {"all": lambda i: not i.startswith("ho"), **{f"{s}/{h}": (lambda i, s=s, h=h: i.startswith(s) and i.count("-") == 1 and h in i)
                                       for s in ("bn", "en", "mx") for h in ("print", "hand")},
             "poor photos": lambda i: i.count("-") == 2, "held out": lambda i: i.startswith("ho")}
    kept = {name: [r for r in results if test(r["id"])] for name, test in names.items()}
    return {name: summary(rows) for name, rows in kept.items() if rows}


def main(argv=None):
    parser = argparse.ArgumentParser(description="Measure the prescription readers on the made-up set.")
    parser.add_argument("folder")
    parser.add_argument("--out", required=True)
    parser.add_argument("--cloud", choices=list(cloud_ai.PROVIDERS))
    parser.add_argument("--both", action="store_true", help="with --cloud: the OCR engine compared with that provider")
    parser.add_argument("--jobs", type=int, default=3, help="pages read at the same time")
    args = parser.parse_args(argv)
    out = Path(args.out).resolve()
    if Path(__file__).resolve().parents[3] in out.parents:
        parser.error("--out must be outside the repository")
    config = None if args.cloud and not args.both else ocr.check_available()
    readers = ([engine_reader(config)] if config else []) + ([cloud_reader(args.cloud)] if args.cloud else [])
    read = both(*readers) if len(readers) == 2 else readers[0]
    name = " + ".join(([config["identity"]["model_version"]] if config else []) + ([args.cloud] if args.cloud else []))
    cases = load_cases(args.folder)
    alone = [measure(c, read)["seconds"] for c in cases[:3]]  # one at a time: the time a patient waits
    with ThreadPoolExecutor(1 if args.cloud else args.jobs) as pool:
        results = list(pool.map(lambda c: measure(c, read), cases))
    report = {"reader": name, "rules": structuring.VERSION, "seconds": round(statistics.median(alone), 1), "groups": groups(results),
              "cases": [{"id": r["id"], "error": r["error"], **summary([r])} for r in results]}
    out.write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(f"{name}  {report['seconds']} s a page")
    columns = ("pages", "failed", "cer", "wer", "cer_bangla", "cer_latin", *PARTS, "tests_f1", "parts", "wrong", "wrong_unmarked", "right_but_marked")
    print("group".ljust(12), *(c[:10].rjust(10) for c in columns))
    for group, row in report["groups"].items():
        print(group.ljust(12), *(str("-" if row[c] is None else row[c]).rjust(10) for c in columns))
    return 0


if __name__ == "__main__":
    sys.exit(main())
