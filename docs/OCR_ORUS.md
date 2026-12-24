# Orus-OCR 0.1: the reader of prescriptions (Bangla, English, mixed)

Status 2026-12-24: implemented and measured on made-up papers only. **Not measured on real handwriting.** Decision: DECISIONS Q5b.
**For non-commercial use only** (see Licence).

## What it is

- A small OCR (about 8 MB, no GPU) that finds the lines of a page and reads printed and handwritten Bangla, English and both in one
  line. Model: `huggingface.co/mhabrar/Orus-OCR-V0`, pinned to revision `61c1d7dd5a320a62adfc5d22ac9ee45a351b1f05`.
- It runs on the server. No page is sent anywhere and there is no quota.
- It gives text, the place of each line and a confidence per line. The confidence says how sure it is of the letters, never that a
  dose is right; the page says so. What the text means is decided by fixed rules (`capture/structuring.py`).
- It implements the adapter contract **version 0, which is test-only** (D17, D18 unchanged), like PaddleOCR and Jonaki.

| File | Role |
|---|---|
| `capture/adapters/orus.py` | the adapter; its command prints the approved-list entry |
| `capture/adapters/orus_runner.py` | runs the model in a separate Python environment, as a child process |
| `capture/adapters/orus_requirements.txt` | the packages of that environment; not in `pyproject.toml`, not installed by CI |
| `capture/adapters/orus_LICENSE.txt` | the licences and notices |
| `devtools/orus_prepare.py` | one-time download; refuses a file whose SHA-256 is not the recorded one |

## Set-up

1. Make a Python 3.12 environment and install `orus_requirements.txt` in it.
2. `python -m swasthyoid.devtools.orus_prepare --out DIR` (the only step that uses the network).
3. `python -m swasthyoid.capture.adapters.orus DIR` prints the entry for `OCR_ADAPTERS_APPROVED`.
4. For the worker: `OCR_ADAPTER_PRESCRIPTION=swasthyoid.capture.adapters.orus:orus_ocr`, `ORUS_PYTHON`, `ORUS_MODEL_DIR`, beside the
   ordinary `OCR_ADAPTER`.

The demo server does this itself at its start (`deploy/hf-space/app.py`). If it cannot, PaddleOCR reads the prescriptions as before, in
English only.

## Licence

- Code and weights: "MIT License (Non-Commercial)". The training data includes research-only sets.
- The line detector and the starting weights come from [Indra OCR](https://huggingface.co/datalab-to/indra-ocr), under a modified
  OpenRAIL-M licence: attribution and its use restrictions apply; not for companies above its size limit nor for products that
  compete with its maker.
- So: right for a non-commercial demonstration, **not** for a commercial product. The review page names both with links.

## Measurement, 2026-12-24

**What was read.** 47 images of 13 invented prescriptions, drawn with fonts by `tests/evaluation/rx_samples.py`; what is written on
each is known because the script wrote it. "Handwriting" here is a handwriting-like font, far more regular than a doctor's hand: take these
figures as an upper bound. The rules were improved while looking at the first 38 images; the 9 "held out" ones (other papers, other fonts)
were not used for that.

| 38 images | PaddleOCR English (before) | Orus-OCR and the rules (now) |
|---|---|---|
| Wrong letters, Bangla | 100% | 2.0% |
| Wrong letters, English | 8.4% | 1.9% |
| Medicine name right | 55% | 89% |
| Strength right | 57% | 94% |
| Dose right | 25% | 92% |
| How often right | 22% | 88% |
| How long right | 23% | 90% |
| Tests (F1) | 0.56 | 0.93 |
| Seconds a page (laptop) | 21 | 1.6 |

| Orus-OCR and the rules | Images | Name | Strength | How often | How long | Tests (F1) | Wrong parts | of them not marked |
|---|---|---|---|---|---|---|---|---|
| Bangla, printed | 3 | 100% | 100% | 100% | 100% | 1.00 | 0 of 33 | 0 |
| Bangla, handwriting font | 6 | 100% | 94% | 88% | 94% | 1.00 | 4 of 66 | 0 |
| English, printed | 3 | 100% | 100% | 100% | 100% | 1.00 | 0 of 33 | 0 |
| English, handwriting font | 6 | 75% | 88% | 75% | 69% | 1.00 | 16 of 66 | 3 |
| Mixed, printed | 4 | 100% | 100% | 82% | 91% | 1.00 | 3 of 45 | 0 |
| Mixed, handwriting font | 8 | 77% | 86% | 91% | 95% | 0.88 | 11 of 90 | 3 |
| Poor photos (dark, tilted, turned) | 8 | 90% | 100% | 90% | 90% | 0.81 | 6 of 87 | 1 |
| **Held out** | 9 | 63% | 96% | 83% | 96% | 0.67 | 15 of 99 | 8 |

- The last column matters most: a wrong part shown without a warning. It is not zero: 15 of 519 parts, 14 of them a wrong letter in a
  medicine's name and one "2 times" for "2 times a day". This is why the patient must compare every medicine with the paper before
  anything reaches the timeline.
- The checks for signs of a misreading, added after the first measurement, raised "how often" from 62% to 88% and halved the wrong parts
  (81 to 40 of 420).
- **Lab reports.** On one printed English lab report Orus read 8,450 as 8.450 and 7.1 as 71, at a confidence above 0.85; PaddleOCR read all
  ten results correctly. So Orus reads prescriptions only.
- **Not measured:** Gemini, Cloudflare, Groq, OpenRouter, and the two readings together. No key was available where the
  measurement ran. Real handwriting: no paper with consent was available.

To repeat it: `python -m swasthyoid.tests.evaluation.rx_samples DIR`, then `python -m swasthyoid.tests.evaluation.rx_eval DIR --out REPORT.json`
(`--cloud NAME` for a provider whose key is set, `--both` for the two readings together); the images are made up, so they may be sent.
