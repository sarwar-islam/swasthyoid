"""M2 — extraction pipeline (FRD M2, section 8).

Reads a document's images with an OCR engine, shapes the result into the typed schema with
a confidence per field, and leaves the document in `needs_review` or `extraction_failed`.
It never writes to the timeline: only M3's confirm step creates events.

The OCR engine is the adapter named by OCR_ADAPTER (capture/ocr.py, step 4A). Before anything is
claimed, an isolated probe checks that it is available; if not, nothing is claimed and documents
stay `uploaded` (Option A). Outside test mode no adapter is ever available until an OCR interface
version beyond the test-only version 0 is approved (D18) and the owner approves integration.
OCR_ADAPTER_PRESCRIPTION can name a second adapter, for prescriptions only (Q5b): the one that reads Bangla and handwriting
misread the figures of a printed lab report that the ordinary one read correctly (docs/OCR_ORUS.md).

DEPRECATED, test mode only: an engine passed in as a callable,
engine(pages, doc_type) -> {"engine": name, "raw_text": str, "fields": {...}}, where a field is
{"value", "confidence"} and a repeated group is a list of such dicts.
shortcut: legacy engine path, test-only; remove after 6B parsers replace engine-supplied fields.

A cloud AI provider is ai(pages, doc_type, paths) -> {path: {"value", "confidence"}}. It is
called only for a patient who opted in, and only for the low-confidence fields. A repeated group
the OCR found no rows for at all is asked for by its name ("medications") and answered with a
list of rows, {sub_field: {"value", "confidence"}} each. The worker passes the Gemini provider
(capture/gemini.py) when GEMINI_API_KEY is set (owner decision 2026-12-16, DECISIONS.md Q5).

How a job runs (worker reliability, docs/DECISIONS.md):
  1. claim   short transaction: take a due document other workers are not holding
             (FOR UPDATE SKIP LOCKED), count the attempt, write a fresh claim token and a lease.
  2. work    no transaction open: read the images, renew the lease once, and run the engine in
             a child process that is killed at the hard timeout. The lease is renewed on a
             heartbeat meanwhile.
  3. store   short transaction: keep the result only if the claim token is still ours and the
             lease has not run out. A late or superseded worker changes nothing.
A worker that dies or hangs just stops renewing; when the lease ends the document is due
again as the next attempt, and after the last attempt it becomes extraction_failed.

shortcut: no Celery yet, run_due is a plain function; a runner that calls it is a later step.
"""
import functools
import logging
import multiprocessing
import os
import re
import time
import unicodedata
from datetime import date, datetime, timedelta
from decimal import Decimal, InvalidOperation
from uuid import uuid4

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from swasthyoid import runtime_mode
from swasthyoid.capture import (crosscheck, documents, drugmatch, extraction_crypto, imaging, masking, ocr, parsers, reading,
                                structuring)
from swasthyoid.core import audit

log = logging.getLogger(__name__)

CONFIDENCE_THRESHOLD = 0.85     # manual review: FRD M3 start value, configurable
# Below this confidence a field may be sent to the cloud AI (opt-in patients only).
# DECISION-PENDING: the FRD gives no number for this and does not say it equals the review
# threshold. None means nothing is ever sent, whatever the opt-in.
CLOUD_AI_THRESHOLD = None
# Worker reliability settings. Configurable defaults approved by the owner, not FRD values.
MAX_ATTEMPTS = 3                        # claims per run (a run starts at upload and again at each patient retry)
# Lifetime budget (owner decision 2026-11-14, supersedes Option A): a document gets at most this many ACTUAL OCR
# executions in its whole life, shared by the first run, automatic retries, patient retries and recovery after a
# crash. Persisted in documents.extraction_lifetime_attempts; nothing ever lowers it. Do not raise it.
MAX_LIFETIME_ATTEMPTS = 5
# Failures that retrying cannot fix: no automatic retry, no patient retry (manual entry stays possible). Codes only.
PERMANENT_CODES = frozenset({"model_integrity_failed", "malformed_output", "ImageRejected", "Corrupted",
                             "AttemptBudgetExhausted"})
BACKOFF = timedelta(minutes=1)          # wait before a retry of a run; doubles each time (1, 2 minutes)
LEASE = timedelta(minutes=5)            # how long a claim holds without a heartbeat
HEARTBEAT = timedelta(seconds=60)       # how often a working attempt renews its lease
# The engine runs in a child process that is killed after this long. A database timeout cannot
# stop a hung OCR process; killing it can. None runs the engine inside the worker instead,
# with no heartbeat and no hard timeout. That mode is for unit tests with engines that cannot
# be sent to another process, and is refused unless in test mode (runtime_mode).
HARD_TIMEOUT = timedelta(minutes=10)
# Operations applied to a transient processing copy of each page before the engine sees it (step
# 5B; capture/imaging.py: "exif", "deskew", "denoise", "contrast"). Empty by default: a model
# trained on unprocessed photos may do worse with them, so nothing is on until the model's
# specification and the 9B measurements say so. The stored original is never changed; the copy
# lives in memory for one attempt. NOT recorded in the extraction row (that needs a column).
PREPROCESS = ()

# doc_type -> {field: entry}. An entry is a kind ("text", "number" or "date") or a dict
# {"kind": ..., "required": bool, "rules": [names from RULES]}; a repeated group is
# [{sub_field: entry}]. Fields an engine returns that are not listed here are dropped. A value
# that breaks a rule is never accepted, whatever its confidence. "required" only makes
# missing_required() report the field: M3's confirm step enforces it, M2 does not.
# THE APPROVED FIELD LIST (owner decision D7, 2026-11-14; docs/DECISIONS.md, "Extraction field
# list"): transcription only, every field optional at this stage. The clinical reviewer has not
# been named, so reviewer sign-off is PENDING. tests/approved_fields.py holds the signed list and a
# test fails on any field this table adds or drops. printed_patient_name: stored sealed (D2), advisory flag.
_MEDICATIONS = [{"name_as_written": "text", "strength": "text", "form": "text", "dose_instruction": "text",
                 "duration": "text"}]
SCHEMAS = {
    "prescription": {
        "prescription_date": "date", "prescriber_name": "text", "prescriber_registration": "text",
        "facility_name": "text", "diagnosis_text": "text", "medications": _MEDICATIONS, "advice_text": "text",
        "follow_up_date": "date", "allergy_text": "text", "printed_patient_name": "text",
    },
    "lab_report": {
        "report_date": "date", "lab_name": "text", "printed_patient_name": "text",
        "tests": [{"test_name": "text", "result": "text", "unit": "text", "reference_range": "text"}],
    },
    "discharge_summary": {
        "admission_date": "date", "discharge_date": "date", "follow_up_date": "date", "facility_name": "text",
        "diagnosis_text": "text", "medications": _MEDICATIONS, "allergy_text": "text", "printed_patient_name": "text",
    },
    "other": {},
}
SCHEMA_VERSION = "1"  # bump with any change to SCHEMAS; stored with each extraction (extractions.schema_version)
# The versions latest() reads. Any other version, or none (a row written before the column), is refused, never guessed:
# its fields may follow another list. Add an old version here only together with code that reads its shape.
SUPPORTED_SCHEMA_VERSIONS = frozenset({SCHEMA_VERSION})


class SchemaVersionError(Exception):
    """An extraction's schema version is "missing" or "unsupported" (args[0]). Carries no stored data."""


def check_schema_version(version):
    """The version if it is supported, else SchemaVersionError. Used when writing and when reading a row."""
    if version is None:
        raise SchemaVersionError("missing")
    if not isinstance(version, str) or version not in SUPPORTED_SCHEMA_VERSIONS:
        raise SchemaVersionError("unsupported")
    return version

# Technical checks only. Clinical rules (ranges, units, thresholds) are NOT defined here: they wait
# for the approved field list and the clinical reviewer.
RULES = {
    "not_future": lambda value: date.fromisoformat(value) <= date.today(),
    "positive": lambda value: Decimal(value) > 0,
}

_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%d.%m.%Y")  # day first, as written in Bangladesh
# Shape checks before conversion, ASCII digits only (Bangla digits are converted first): Decimal() and strptime() would
# otherwise accept any script's digits, exponents ("1e3"), underscores ("1_000"), ".5" and mixed separators.
# Two-digit years, month names and thousands separators are refused: the value goes to manual entry, never guessed.
_NUMBER = re.compile(r"[+-]?[0-9]+(?:\.[0-9]+)?")
_DATE = re.compile(r"[0-9]{4}-[0-9]{1,2}-[0-9]{1,2}|[0-9]{1,2}([/.-])[0-9]{1,2}\1[0-9]{4}")


def normalise_numerals(text):
    return text.translate(_BANGLA_DIGITS)


def parse(kind, value):
    """The value in its stored form, or ValueError."""
    text = normalise_numerals(str(value)).strip()
    if not text:
        raise ValueError("empty")
    if kind == "text":
        return text
    if kind == "number":
        if not _NUMBER.fullmatch(text):
            raise ValueError("not a number")
        try:
            number = Decimal(text)
        except InvalidOperation:
            raise ValueError("not a number")
        if not number.is_finite():
            raise ValueError("not a number")
        return str(number)
    if kind == "date":
        if not _DATE.fullmatch(text):
            raise ValueError("not a date")
        for fmt in _DATE_FORMATS:  # the calendar check: 31/02 and month 13 are refused here
            try:
                return datetime.strptime(text, fmt).date().isoformat()
            except ValueError:
                pass
        raise ValueError("not a date")
    raise ValueError(f"unknown kind {kind}")


def _entry(entry):
    """(kind, required, rules) of a schema entry given as a kind or as a dict."""
    if isinstance(entry, str):
        return entry, False, ()
    return entry["kind"], bool(entry.get("required")), tuple(entry.get("rules", ()))


def check_spec(spec):
    """ValueError for an unknown kind or rule anywhere in a doc_type's spec."""
    for name, entry in spec.items():
        for sub in (entry[0].values() if isinstance(entry, list) else [entry]):
            kind, _, rules = _entry(sub)
            if kind not in ("text", "number", "date"):
                raise ValueError(f"{name}: unknown kind {kind}")
            for rule in rules:
                if rule not in RULES:
                    raise ValueError(f"{name}: unknown rule {rule}")


def missing_required(spec, fields):
    """Paths of required fields that have no accepted value (left for manual entry)."""
    return [path for path, entry, holder, key in _slots(spec, fields)
            if _entry(entry)[1] and holder[key]["value"] is None]


def _field(entry, got, threshold, source="ocr"):
    """One schema field. Below the threshold, missing or invalid: left empty for manual entry
    (FRD section 8). `raw` keeps what was read, for the reviewer to see."""
    kind, _, rules = _entry(entry)
    out = {"value": None, "raw": None, "confidence": 0.0, "source": None, "manual_entry": True}
    if not isinstance(got, dict) or got.get("value") is None:
        return out
    try:
        confidence = min(max(float(got.get("confidence", 0)), 0.0), 1.0)
    except (TypeError, ValueError):
        confidence = 0.0
    out.update(raw=str(got["value"]), confidence=confidence, source=source)
    if confidence >= threshold:
        try:
            value = parse(kind, got["value"])
        except ValueError:
            out["error"] = f"invalid_{kind}"
            return out
        broken = next((rule for rule in rules if not RULES[rule](value)), None)
        if broken:
            out["error"] = f"invalid_{broken}"
        else:
            out.update(value=value, manual_entry=False)
    return out


def structure(spec, got, threshold):
    """Shape engine output into the schema: every schema field present, nothing else kept."""
    got = got if isinstance(got, dict) else {}
    out = {}
    for name, kind in spec.items():
        if isinstance(kind, list):
            rows = got.get(name) if isinstance(got.get(name), list) else []
            out[name] = [{sub: _field(k, row.get(sub), threshold) for sub, k in kind[0].items()}
                         for row in rows if isinstance(row, dict)]
        else:
            out[name] = _field(kind, got.get(name), threshold)
    return out


def _slots(spec, fields):
    """(path, kind, holder, key) for every field, e.g. path "items[0].name"."""
    for name, kind in spec.items():
        if isinstance(kind, list):
            for i, row in enumerate(fields[name]):
                for sub, k in kind[0].items():
                    yield f"{name}[{i}].{sub}", k, row, sub
        else:
            yield name, kind, fields, name


def _outgoing(conn, doc, pages, own=None):
    """What leaves the server: copies of this one document's pages, without metadata (EXIF, the place it was taken) and with the lines
    covered that hold only the patient's name, number or Health ID, when this server's own reading found them (capture/masking.py)."""
    from swasthyoid import pii  # here, not on top: the OCR child processes load this module and need no keys
    covers = {}
    if own is not None:
        phone, health_id = conn.execute("SELECT phone_enc, health_id FROM patients WHERE id = %s", [doc["patient_id"]]).fetchone()
        covers = masking.covers(own["checked"]["lines"], pii.decrypt(phone), health_id)
    return [imaging.strip_metadata(page, covers.get(n, ()))[0] for n, page in enumerate(pages, 1)]


def _sent(conn, doc, provider=None):
    """The audit entry the patient sees in the access history, written before the photos go to that provider."""
    audit.append(conn, action="cloud_ai.send", result="allow", reason=provider, patient_id=doc["patient_id"], purpose="CLOUD_AI",
                 resource_type="document", resource_id=doc["id"])


def _cloud_ai(conn, doc, pages, spec, fields, ai, threshold, ai_threshold):
    """Send fields below ai_threshold to the cloud AI, only if the patient opted in. An answer
    is judged against the review threshold like any other reading, and never replaces an
    accepted value with a rejected one."""
    if ai is None or ai_threshold is None:
        return
    low = [s for s in _slots(spec, fields)
           if s[2][s[3]]["confidence"] < ai_threshold and "error" not in s[2][s[3]]]
    # a group with no rows has no slots: ask for it whole (handwriting usually gives no rows at all)
    empty = [name for name, kind in spec.items() if isinstance(kind, list) and not fields[name]]
    opted_in = conn.execute("SELECT cloud_ai_opt_in FROM patients WHERE id = %s", [doc["patient_id"]]).fetchone()[0]
    # one line per outcome, ids and counts only (never document content), so the Space log says where a reading stopped
    if opted_in is not True or not (low or empty):
        log.info("cloud_ai: code=skipped reason=%s document=%s",
                 "not_opted_in" if opted_in is not True else "nothing_to_ask", doc["id"])
        return
    _sent(conn, doc)
    asked = empty + [s[0] for s in low]
    try:
        answers = ai(_outgoing(conn, doc, pages), doc["doc_type"], asked)
    except Exception as e:
        # provider error: those fields simply stay for manual entry. A ProviderError's argument is a fixed reason code.
        reason = type(e).__name__ + (f":{e.args[0]}" if type(e).__name__ == "ProviderError" and e.args else "")
        log.info("cloud_ai: code=failed document=%s reason=%s", doc["id"], reason)
        return
    if not isinstance(answers, dict):
        log.info("cloud_ai: code=failed document=%s reason=not_a_dict", doc["id"])
        return
    for name in empty:
        rows = answers.get(name)
        if isinstance(rows, list):
            fields[name] = [{sub: _field(k, row.get(sub), threshold, source="cloud_ai") for sub, k in spec[name][0].items()}
                            for row in rows if isinstance(row, dict)]
    for path, kind, holder, key in low:
        if path in answers:
            answer = _field(kind, answers[path], threshold, source="cloud_ai")
            if holder[key]["manual_entry"] or not answer["manual_entry"]:
                holder[key] = answer
    filled = sum(1 for _, _, holder, key in _slots(spec, fields)
                 if holder[key].get("source") == "cloud_ai" and not holder[key]["manual_entry"])
    log.info("cloud_ai: code=answered document=%s asked=%d returned=%d filled=%d",
             doc["id"], len(asked), len(answers), filled)


# Engines that read Bangla and English, printed and handwritten: their lines are put into a whole reading on the server
# (capture/structuring.py, DECISIONS Q5b), for every patient. Another engine's text goes through the parsers only.
LAYOUT_ENGINES = frozenset({"orus-ocr"})
ON_SERVER = "on_server"


def _code_of(e):
    """A failure of the cloud step as a fixed code: a ProviderError's and a ReadingInvalid's argument is one."""
    return type(e).__name__ + (f":{e.args[0]}" if type(e).__name__ in ("ProviderError", "ReadingInvalid") and e.args else "")


def _own_read(doc, got, pages, identity):
    """The reading made on this server from the OCR's lines; None when nothing was read, or when putting the lines into
    items failed (the fixed fields and manual entry then apply)."""
    try:
        sizes = [imaging.shown_size(page) for page in pages]
        raw = structuring.structure(got, sizes)
        if raw is None:
            log.info("reading: code=nothing_recognised document=%s", doc["id"])
            return None
        checked = {**reading.validate(raw, pages=len(pages)), "lines": structuring.transcript(got, sizes)}
    except Exception as e:
        log.warning("reading: code=failed document=%s reason=%s", doc["id"], type(e).__name__)
        return None
    log.info("reading: code=read document=%s items=%d lines=%d", doc["id"], len(checked["items"]), len(checked["lines"]))
    return {"checked": checked, "provider": ON_SERVER, "model": f"{identity['model_version']}; {structuring.MODEL}",
            "prompt": structuring.VERSION}


def _unsure(own):
    """A reading to put second: no medicine found, or an average line the OCR itself is unsure of."""
    scores = [line["confidence"] for line in own["checked"]["lines"] if line["confidence"] is not None]
    return not any(i["category"] == "medication" for i in own["checked"]["items"]) \
        or (bool(scores) and sum(scores) / len(scores) < structuring.UNSURE)


def _from_transcription(raw, pages):
    """A model that only copied the text off the ORIGINAL photos: the same rules as our own reading put it into items."""
    got, sizes = reading.transcribed(raw, pages), [(1, 1)] * pages  # no boxes to place
    items = structuring.structure(got, sizes)
    if items is None:
        raise reading.ReadingInvalid("nothing_recognised")
    return {**reading.validate(items, pages=pages), "lines": structuring.transcript(got, sizes)}


def _organised(read):
    """Whether a reading has any known part of the paper, and not only its lines."""
    return structuring.recognised(read["checked"]["items"])


def _cloud_read(conn, doc, pages, reader, own=None, transcribe=False):
    """The cloud reading for a patient who opted in (DECISIONS Q5a R3), checked by reading.validate, returned for storing with
    the extraction. A `cloud_ai.send` audit entry comes before each provider's first request. Logs ids, counts and codes only.
    With transcribe (a prescription this server can read itself, Q5b) the cloud only copies the text and is compared with
    `own`; otherwise it reads the whole document. A failure leaves `own` as it is, saying so, or None (the fixed fields and
    manual entry then apply)."""
    opted_in = conn.execute("SELECT cloud_ai_opt_in FROM patients WHERE id = %s", [doc["patient_id"]]).fetchone()[0]
    if opted_in is not True:
        log.info("cloud_ai: code=skipped reason=not_opted_in document=%s", doc["id"])
        return own
    try:
        prompt, check = (reading.TRANSCRIBE, lambda raw: _from_transcription(raw, len(pages))) if transcribe \
            else (reading.PROMPT, lambda raw: reading.validate(raw, pages=len(pages)))
        checked, model, name = reader["read"](_outgoing(conn, doc, pages, own), prompt, check, functools.partial(_sent, conn, doc))
    except Exception as e:
        log.info("cloud_ai: code=failed document=%s reason=%s", doc["id"], _code_of(e))
        if own is not None:
            own["checked"]["second"] = {"state": "failed", "reason": _code_of(e)[:100]}
        return own
    finally:
        from swasthyoid.capture import cloud_ai  # here, not on top: every OCR child process loads this module and needs no httpx
        cloud_ai.record(conn, reader.get("calls", []))
    log.info("cloud_ai: code=read document=%s items=%d dropped=%d stripped=%d summary=%s", doc["id"],
             len(checked["items"]), len(checked["dropped"]), len(checked["stripped"]),
             "yes" if checked["summary"] else "no")
    cloud = {"checked": checked, "provider": name, "model": model,
             "prompt": reading.TRANSCRIBE_VERSION if transcribe else reading.PROMPT_VERSION}
    if own is None or not _organised(own):  # nothing to compare it with
        return cloud
    first, second = (cloud, own) if _unsure(own) else (own, cloud)
    if first is cloud:  # the patient's lines were covered on the photo, so only our own reading has them
        there = {i["label"] for i in checked["items"] if i["category"] == "patient"}
        checked["items"] += [{**i, "id": f"p{n}"} for n, i in enumerate(own["checked"]["items"], 1)
                             if i["category"] == "patient" and i["label"] not in there]
    marked = crosscheck.compare(first["checked"], second["checked"])
    first["checked"].update(second={"state": "compared", "differences": marked}, summary=structuring.summary(first["checked"]["items"]))
    log.info("reading: code=compared document=%s first=%s differences=%d", doc["id"], first["provider"], marked)
    return {"checked": first["checked"], "provider": f"{first['provider']}+{second['provider']}",
            "model": f"{first['model']}; {second['model']}", "prompt": f"{first['prompt']}; {second['prompt']}"}


def _cloud_organise(conn, doc, pages, reader, copied):
    """The copied text fits none of our layout rules: the AI that read it is asked what each part is (DECISIONS Q5c). Its
    items are checked like any AI reading, and a word that is not in the copied text is marked for the patient. The copied
    lines stay the reading when this fails."""
    got = _cloud_read(conn, doc, pages, reader)
    if got is None or not _organised(got):
        return copied
    lines = copied["checked"]["lines"]
    marked = crosscheck.flag_unsupported(got["checked"]["items"], lines)
    log.info("reading: code=organised document=%s items=%d marked=%d", doc["id"], len(got["checked"]["items"]), marked)
    return {**got, "checked": {**got["checked"], "lines": lines}}


def _match_medications(fields, catalog):
    """Attach drug-name CANDIDATES for each medication row (Phase 7B; docs/DRUG_CATALOG.md). Nothing is selected, verified or
    written into any schema field: the result sits under the reserved key `catalog_matches`, inside the sealed `fields`, with the
    catalog's version and source. The reading used is the row's raw text, accepted or not (the reviewer sees the same text). A
    failure for one row is recorded as status "unavailable" by code only and never fails the extraction. The matching rules
    (exact normalised phrase windows, strength and form checks) are provisional, owned by the clinical reviewer (D8)."""
    rows = []
    for i, row in enumerate(fields.get("medications") or []):
        cell = row.get("name_as_written") if isinstance(row, dict) else None
        text = cell.get("raw") or cell.get("value") if isinstance(cell, dict) else None
        if not isinstance(text, str) or not text.strip():
            continue
        try:
            rows.append({"row": i, **drugmatch.match_row(text, catalog)})
        except Exception:
            rows.append({"row": i, "status": "unavailable"})
    fields["catalog_matches"] = {"catalog": catalog.provenance(), "rows": rows}


def _store(conn, document_id, version, engine, fields, raw_text, config=None, preprocessing=None):
    """config is the checked adapter (ocr.check_available) for an OCR result; None for manual
    entry and the legacy test path, whose identity columns stay NULL. preprocessing is the list of operations applied to
    the working copy for THIS extraction ([] when none; None when not recorded, as for a manual entry)."""
    identity = config["identity"] if config else {}
    extraction_id = uuid4()
    # D2: the fields are sealed and the append-only row keeps only the raw text's hash; the text itself is a
    # token in extraction_raw_texts, deleted when the document is verified or rejected
    conn.execute(
        "INSERT INTO extractions (id, document_id, version, engine, fields, raw_text, raw_text_sha256, engine_id, "
        "model_version, model_checksum, adapter_interface_version, adapter_version, preprocessing, schema_version) "
        "VALUES (%s, %s, %s, %s, %s, '', %s, %s, %s, %s, %s, %s, %s, %s)",
        [extraction_id, document_id, version, engine, Jsonb(extraction_crypto.seal_fields(fields)),
         extraction_crypto.sha256(raw_text), identity.get("engine_id"),
         identity.get("model_version"), config and config["model_checksum"], config and config["interface_version"],
         identity.get("adapter_version"), preprocessing, check_schema_version(SCHEMA_VERSION)],
    )
    if raw_text:
        conn.execute("INSERT INTO extraction_raw_texts (extraction_id, document_id, ciphertext) VALUES (%s, %s, %s)",
                     [extraction_id, document_id, extraction_crypto.seal_text(raw_text)])


def _next_version(conn, document_id):
    return conn.execute(
        "SELECT coalesce(max(version), 0) + 1 FROM extractions WHERE document_id = %s", [document_id]).fetchone()[0]


class AttemptFailed(Exception):
    """This attempt is over; args[0] is a short reason with no document text."""


class LeaseLost(Exception):
    """The claim is no longer ours. Stop, and change nothing."""


class WorkerConnectionLost(Exception):
    """The worker's database connection is gone. Nothing more was written for the attempt: it
    stays counted and claimed until its lease ends, then the document is due again. The caller
    must open a new connection; __cause__ is the original error."""


_DUE = "(status = 'uploaded' OR (status = 'extracting' AND next_extraction_at <= clock_timestamp()))"
_MINE = "id = %s AND extraction_claim = %s AND status = 'extracting'"
_DEFAULTS = ("threshold", "ai_threshold", "max_attempts", "backoff", "lease", "heartbeat", "hard_timeout",
             "availability_timeout", "preprocess", "catalog", "reader")
_TEST_MODE = f"APP_ENV=test and {runtime_mode.CONFIRM}=1"
# How many availability probes in this process found the adapter unavailable. Only grows; the runner compares it before and
# after a run_due() call to count consecutive unavailable cycles (D13 alert). A count, no document data.
probe_failures = 0


def _duration(o, name, *, zero_ok=False):
    """o[name] must be a timedelta above zero (or from zero, with zero_ok). The message names the
    option and never the value."""
    value = o[name]
    if not isinstance(value, timedelta):
        raise TypeError(f"extraction option {name} must be a datetime.timedelta")
    if value < timedelta(0) or (value == timedelta(0) and not zero_ok):
        raise ValueError(f"extraction option {name} must be {'zero or ' if zero_ok else ''}positive")


def _fraction(o, name):
    """o[name] must be a number from 0 to 1 inclusive; not a bool, NaN or infinite."""
    value = o[name]
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(f"extraction option {name} must be a number")
    if not 0 <= value <= 1:  # false for NaN and infinity too
        raise ValueError(f"extraction option {name} must be between 0 and 1")


def _attempts(value):
    if isinstance(value, bool) or not isinstance(value, int):
        raise TypeError("extraction option max_attempts must be an integer")
    if value < 1:
        raise ValueError("extraction option max_attempts must be at least 1")


PREPROCESS_OPERATIONS = ("exif", "deskew", "denoise", "contrast")


def _preprocess(value):
    if isinstance(value, (str, bytes)) or not isinstance(value, (tuple, list)):
        raise TypeError("extraction option preprocess must be a tuple of operation names")
    if len(set(value)) != len(value) or any(op not in PREPROCESS_OPERATIONS for op in value):
        raise ValueError(f"extraction option preprocess must hold distinct names from {PREPROCESS_OPERATIONS}")


def _working_copy(pages, operations):
    """Processing copies of the page bytes, or the same objects when no operation is switched on.
    Returns (copies, applied): `applied` is the operations that ran, in the order process() runs them (the same for every page).
    Raises imaging.ImageRejected for a page that cannot be decoded; the originals are only read."""
    if not operations:
        return pages, []
    done = [imaging.process(page, **{op: True for op in operations}) for page in pages]
    return [copy for copy, _ in done], done[0][1]


def _settings(given):
    """Per-call settings over the module constants, read now so they can be reconfigured."""
    runtime_mode.check_test_mode_config()  # fail closed before anything else
    try:
        extraction_crypto.check_key()  # nothing is claimed if the result could not be stored sealed (D2)
    except extraction_crypto.KeyError_ as problem:
        raise RuntimeError(f"EXTRACTION_KEY is {problem.args[0]}") from None
    unknown = set(given) - set(_DEFAULTS)
    if unknown:
        raise TypeError(f"unknown extraction options: {sorted(unknown)}")
    o = {"threshold": CONFIDENCE_THRESHOLD, "ai_threshold": CLOUD_AI_THRESHOLD, "max_attempts": MAX_ATTEMPTS,
         "backoff": BACKOFF, "lease": LEASE, "heartbeat": HEARTBEAT, "hard_timeout": HARD_TIMEOUT,
         "availability_timeout": ocr.AVAILABILITY_TIMEOUT, "preprocess": PREPROCESS, "catalog": None, "reader": None,
         **given}
    if o["availability_timeout"] is None:
        o["availability_timeout"] = ocr.AVAILABILITY_TIMEOUT  # None means "the default"
    if o["hard_timeout"] is None:
        if not runtime_mode.is_test_mode():
            raise RuntimeError(f"in-process OCR (no heartbeat, no hard timeout) is only allowed with {_TEST_MODE}")
    else:
        _duration(o, "hard_timeout")
    for name in ("lease", "heartbeat", "availability_timeout"):
        _duration(o, name)
    _duration(o, "backoff", zero_ok=True)
    _fraction(o, "threshold")
    if o["ai_threshold"] is not None:  # None: nothing is ever sent to the cloud AI
        _fraction(o, "ai_threshold")
    _attempts(o["max_attempts"])
    _preprocess(o["preprocess"])
    if o["catalog"] is not None and not isinstance(o["catalog"], drugmatch.Catalog):
        raise TypeError("extraction option catalog must be a drugmatch.Catalog or None")
    if o["reader"] is not None and not (isinstance(o["reader"], dict) and callable(o["reader"].get("read"))):
        raise TypeError("extraction option reader must be cloud_ai.reader() or None")
    if o["hard_timeout"] is not None and o["heartbeat"] >= o["lease"]:
        raise ValueError("heartbeat must be shorter than the lease, or every lease runs out before it is renewed")
    return o


def _engine(engine, o):
    """(engine for the attempt, adapter config or None), or (None, None) if no adapter is
    available. Runs before anything is claimed. A probe failure writes nothing: no claim, no
    attempt, no row; the document stays `uploaded`. It is logged with codes only."""
    if engine is not None:
        if not runtime_mode.is_test_mode():
            raise RuntimeError(f"legacy engine callables are deprecated and only allowed with {_TEST_MODE}")
        return engine, None
    global probe_failures
    started = time.monotonic()
    try:
        config = ocr.check_available(o["availability_timeout"])
    except ocr.AdapterError as e:
        probe_failures += 1
        log.warning("ocr adapter unavailable: code=%s stage=probe ref=%s duration_ms=%d", e.code,
                    os.environ.get("OCR_ADAPTER") or "-", (time.monotonic() - started) * 1000)
        return None, None
    return functools.partial(ocr.run_attempt, config), config


def _engine_for(job, engine, config, o):
    """The adapter OCR_ADAPTER_PRESCRIPTION names, for a prescription; otherwise, and when that one is unavailable, the
    ordinary one that was checked before the claim."""
    ref = os.environ.get("OCR_ADAPTER_PRESCRIPTION")
    if config is None or not ref or job["doc_type"] != "prescription":
        return engine, config
    try:
        config = ocr.check_available(o["availability_timeout"], ref)
    except ocr.AdapterError as e:
        log.warning("prescription ocr adapter unavailable, the ordinary one reads: code=%s stage=probe document=%s", e.code, job["id"])
        return engine, config
    return functools.partial(ocr.run_attempt, config), config


def _code(e):
    return e.code if isinstance(e, ocr.AdapterError) else type(e).__name__


def claim(conn, document_id=None, *, lease=None, max_attempts=None):
    """Take one due document for one attempt, or return None if there is none to take.

    Counts the attempt and writes a new claim token and lease in one short transaction. A
    document another worker has locked is skipped, never waited for. A document whose
    attempts are used up (its last attempt never reported back) is closed as
    extraction_failed here. Returns {id, patient_id, doc_type, attempt, version, token}.
    """
    if not conn.autocommit:
        raise ValueError("extraction needs an autocommit connection, so each step commits on its own")
    # only an omitted value or None selects the default; an explicit zero is refused, not replaced
    lease = LEASE if lease is None else lease
    max_attempts = MAX_ATTEMPTS if max_attempts is None else max_attempts
    _duration({"lease": lease}, "lease")
    _attempts(max_attempts)
    while True:
        with conn.transaction():
            doc = conn.cursor(row_factory=dict_row).execute(
                f"SELECT * FROM documents WHERE {_DUE} {'AND id = %s' if document_id else ''} "
                "ORDER BY created_at, id LIMIT 1 FOR UPDATE SKIP LOCKED",
                [document_id] if document_id else [],
            ).fetchone()
            if doc is None:
                return None
            exhausted = doc["extraction_lifetime_attempts"] >= MAX_LIFETIME_ATTEMPTS
            if not exhausted and doc["extraction_attempts"] < max_attempts:
                token = uuid4()
                conn.execute(
                    "UPDATE documents SET status = 'extracting', extraction_attempts = extraction_attempts + 1, "
                    "extraction_claim = %s, next_extraction_at = clock_timestamp() + %s, "
                    # a claim that was still set means the previous attempt never reported back
                    "extraction_error = CASE WHEN extraction_claim IS NULL THEN extraction_error ELSE 'LeaseExpired' END, "
                    "updated_at = clock_timestamp() WHERE id = %s",
                    [token, lease, doc["id"]],
                )
                return {"id": doc["id"], "patient_id": doc["patient_id"], "doc_type": doc["doc_type"],
                        "attempt": doc["extraction_attempts"] + 1, "version": _next_version(conn, doc["id"]),
                        "token": token, "executions": doc["extraction_lifetime_attempts"]}
            conn.execute(  # the run's claims, or the lifetime executions, are used up: close it, run nothing
                "UPDATE documents SET status = 'extraction_failed', extraction_claim = NULL, "
                "next_extraction_at = NULL, extraction_error = %s, updated_at = clock_timestamp() "
                "WHERE id = %s", ["AttemptBudgetExhausted" if exhausted else "LeaseExpired", doc["id"]])
        if document_id:
            return None


def _renew(conn, job, lease):
    """Heartbeat: push the lease forward. False if the claim is gone or the lease already ran out."""
    return conn.execute(
        f"UPDATE documents SET next_extraction_at = clock_timestamp() + %s "
        f"WHERE {_MINE} AND next_extraction_at > clock_timestamp()",
        [lease, job["id"], job["token"]],
    ).rowcount == 1


def _child(engine, pages, doc_type, out, limit):
    """Runs in the child process: the engine, and nothing that touches the database. Its own
    process group on Linux; a watchdog ends the group if the worker dies or the limit passes."""
    ocr.enter_child(limit)
    try:
        out.send(("ok", engine(pages, doc_type)))
    except BaseException as e:
        out.send(("failed", _code(e)))  # a code or type name, never the message
    finally:
        ocr.kill_descendants(os.getpid())  # nothing the engine started outlives it, whatever session it is in


def _release(child, out, results):
    """Stop the child and close both pipe ends; every step runs even if one fails, an interrupt
    included. Returns the most serious failure (an interrupt such as KeyboardInterrupt outranks an
    ordinary error, otherwise the first), or None. The caller decides what to raise."""
    worst = None
    for step in (lambda: ocr.stop_child(child), out.close, results.close):
        try:
            step()
        except BaseException as e:  # deferred, never dropped: re-raised by the caller
            if worst is None or (isinstance(worst, Exception) and not isinstance(e, Exception)):
                worst = e
    return worst


def _run_engine(engine, pages, doc_type, hard_timeout, heartbeat, renew):
    """The engine's result. Raises AttemptFailed (engine error, child died, hard timeout) or
    LeaseLost. With a hard timeout the engine runs in a child process whose process group is
    always killed before this returns."""
    if hard_timeout is None:
        try:
            return engine(pages, doc_type)
        except Exception as e:
            raise AttemptFailed(_code(e))
    spawn = multiprocessing.get_context("spawn")
    results, out = spawn.Pipe(duplex=False)
    child = spawn.Process(target=_child, args=(engine, pages, doc_type, out, hard_timeout.total_seconds() + 5),
                          daemon=True)
    try:
        child.start()
        out.close()  # so that EOF arrives once the child exits
        deadline = time.monotonic() + hard_timeout.total_seconds()
        while True:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise AttemptFailed("HardTimeout")
            try:
                ready = results.poll(min(heartbeat.total_seconds(), remaining))
                if ready:
                    outcome, value = results.recv()
            except (EOFError, OSError):  # includes BrokenPipeError from poll() on Windows
                raise AttemptFailed("WorkerDied")
            if ready:
                if outcome != "ok":
                    raise AttemptFailed(value)
                break
            if not renew():
                raise LeaseLost()
    except BaseException:
        failure = _release(child, out, results)  # a primary exception is in flight: it wins
        if failure is not None:
            if not isinstance(failure, Exception):
                raise failure  # an interrupt during cleanup is never suppressed; the primary stays as its context
            log.warning("ocr child cleanup failed: code=%s stage=cleanup", type(failure).__name__)
        raise
    failure = _release(child, out, results)
    if failure is not None:
        raise failure  # an otherwise successful result is not returned over a failed cleanup
    return value


def _fail(conn, job, reason, max_attempts, backoff):
    """Record a failed attempt, if the claim is still ours and inside its lease. The last
    attempt closes the document. A stale worker writes nothing: the next claim deals with it."""
    final = (job["attempt"] >= max_attempts or job.get("executions", 0) >= MAX_LIFETIME_ATTEMPTS
             or str(reason) in PERMANENT_CODES)  # no retry of what retrying cannot fix, or past the lifetime budget
    conn.execute(
        f"UPDATE documents SET status = %s, extraction_claim = NULL, extraction_error = %s, "
        f"next_extraction_at = CASE WHEN %s THEN NULL ELSE clock_timestamp() + %s END, "
        f"updated_at = clock_timestamp() WHERE {_MINE} AND next_extraction_at > clock_timestamp()",
        ["extraction_failed" if final else "extracting", str(reason)[:100], final,
         backoff * 2 ** (job["attempt"] - 1), job["id"], job["token"]],
    )


def _fail_unless_disconnected(conn, job, reason, cause, o):
    # codes and ids only: never a message, document text, OCR output or artifact content
    log.warning("ocr attempt failed: code=%s stage=attempt document=%s attempt=%d",
                str(reason)[:100], job["id"], job["attempt"])
    # a lost connection cannot record the failure; do not try another write on it
    if conn.closed:
        raise WorkerConnectionLost() from cause
    _fail(conn, job, reason, o["max_attempts"], o["backoff"])


def _begin_execution(conn, job, lease):
    """Reserve ONE actual OCR execution for this claim, immediately before the engine starts, and return how
    many executions the document has used including this one. One UPDATE does the check and the count, behind
    the claim fence and the lease, so no number of workers or retry requests can reserve more than remain.
    Nothing before this point (reading the images, preprocessing, a failed claim) consumes the budget.
    Raises LeaseLost if the claim is gone or the lease ran out, AttemptFailed("AttemptBudgetExhausted") if the
    lifetime budget is used up."""
    row = conn.execute(
        f"UPDATE documents SET extraction_lifetime_attempts = extraction_lifetime_attempts + 1, "
        f"next_extraction_at = clock_timestamp() + %s, updated_at = clock_timestamp() "
        f"WHERE {_MINE} AND next_extraction_at > clock_timestamp() AND extraction_lifetime_attempts < %s "
        f"RETURNING extraction_lifetime_attempts",
        [lease, job["id"], job["token"], MAX_LIFETIME_ATTEMPTS]).fetchone()
    if row is not None:
        return row[0]
    mine = conn.execute(f"SELECT 1 FROM documents WHERE {_MINE} AND next_extraction_at > clock_timestamp()",
                        [job["id"], job["token"]]).fetchone()
    if mine is None:
        raise LeaseLost()
    raise AttemptFailed("AttemptBudgetExhausted")


def _attempt(conn, job, engine, ai, o, config=None):
    """Work and store for one claimed attempt. Never raises for a failed attempt, except
    WorkerConnectionLost when the database connection is lost: then nothing more is written and
    the lease expiry makes the document due again. config is the checked adapter, or None for
    the deprecated test-only engine callable."""
    try:
        engine, config = _engine_for(job, engine, config, o)
        images = documents.get(conn, job["id"])["images"]
        pages = [documents.read_image(conn, job["id"], i["n"])[1] for i in images]
        # reading ran without a heartbeat: confirm, and extend, the lease before the engine starts
        if not _renew(conn, job, o["lease"]):
            raise LeaseLost()
        used, applied = _working_copy(pages, o["preprocess"])  # transient; `pages` stays the stored originals
        media = ["image/png"] * len(images) if o["preprocess"] else [image["content_type"] for image in images]
        work = used if config is None else [
            {"page_number": n, "image": data, "media_type": kind}
            for n, (kind, data) in enumerate(zip(media, used), 1)]
        job["executions"] = _begin_execution(conn, job, o["lease"])  # from here an OCR execution is counted
        got = _run_engine(engine, work, job["doc_type"], o["hard_timeout"], o["heartbeat"],
                          lambda: _renew(conn, job, o["lease"]))
        spec = SCHEMAS.get(job["doc_type"], {})
        if config is None:
            fields, raw_text, name = structure(spec, got.get("fields"), o["threshold"]), \
                str(got.get("raw_text") or ""), str(got.get("engine") or "unknown")
        else:
            if config["interface_version"] == 0 and not runtime_mode.is_test_mode():
                raise ocr.AdapterError("engine_unavailable")  # never store a version 0 result outside test mode
            # validated again here: the child's own check ran next to adapter code that could change it
            got = ocr.validate_result(got, len(work), config["identity"])
            # fields come from parsers (step 6B), not from OCR; items and positions are never stored
            fields, raw_text, name = structure(spec, parsers.parse(job["doc_type"], got, patient_name=True), o["threshold"]), \
                ocr.raw_text_v0(got), config["identity"]["engine_id"]
        # a prescription is read whole on this server when the OCR reads Bangla (Q5b); an opted-in patient's document also
        # by the cloud (Q5a R3); without a reader the field-filling cloud step as before
        whole = config is not None and config["identity"]["engine_id"] in LAYOUT_ENGINES and job["doc_type"] == "prescription"
        read = _own_read(job, got, used, config["identity"]) if whole else None
        if o["reader"] is not None:
            if not _renew(conn, job, o["lease"]):  # the providers' time limits together fit in one lease
                raise LeaseLost()
            read = _cloud_read(conn, job, pages, o["reader"], read, transcribe=whole)
            if whole and read is not None and read["provider"] != ON_SERVER and not _organised(read):
                if not _renew(conn, job, o["lease"]):  # a second round of requests needs a lease of its own
                    raise LeaseLost()
                read = _cloud_organise(conn, job, pages, o["reader"], read)
        if o["reader"] is None:
            _cloud_ai(conn, job, pages, spec, fields, ai, o["threshold"], o["ai_threshold"])
        if o["catalog"] is not None and "medications" in spec:
            _match_medications(fields, o["catalog"])  # candidates only; off unless the worker was given a catalog
        with conn.transaction():
            # the fence: only the current claim, inside its lease, may store a result
            mine = conn.execute(
                f"SELECT 1 FROM documents WHERE {_MINE} AND next_extraction_at > clock_timestamp() FOR UPDATE",
                [job["id"], job["token"]]).fetchone()
            if mine is None:
                raise LeaseLost()
            _store(conn, job["id"], job["version"], name, fields, raw_text, config, applied)
            if read is not None:
                reading.store(conn, job["id"], read["checked"], provider=read["provider"], model=read["model"],
                              prompt_version=read["prompt"])
            conn.execute(
                "UPDATE documents SET status = 'needs_review', extraction_claim = NULL, extraction_error = NULL, "
                "next_extraction_at = NULL, updated_at = clock_timestamp() WHERE id = %s", [job["id"]])
    except LeaseLost:
        # another attempt owns the document now, or will: leave everything as it is
        log.warning("ocr attempt lease lost: code=LeaseLost stage=attempt document=%s attempt=%d",
                    job["id"], job["attempt"])
    except AttemptFailed as e:
        _fail_unless_disconnected(conn, job, e.args[0], e, o)
    except Exception as e:
        _fail_unless_disconnected(conn, job, _code(e), e, o)


def extract(conn, document_id, version, engine=None, ai=None, **options):
    """Run one extraction job. Keyed by (document_id, version): a repeat, a job for a document
    that is not due, one another worker holds, or no available OCR adapter, does nothing and
    returns False. engine=None uses the configured adapter; a callable is the deprecated
    test-only path. Options: threshold, ai_threshold, max_attempts, backoff, lease, heartbeat,
    hard_timeout, availability_timeout (None: the default). Invalid values raise TypeError or
    ValueError before anything is claimed or probed.
    Raises WorkerConnectionLost if the connection is lost during the attempt: open a new one.
    Raises RuntimeError, before anything is claimed, if APP_ENV=test lacks its confirmation."""
    o = _settings(options)
    engine, config = _engine(engine, o)
    if engine is None or version != _next_version(conn, document_id):
        return False
    job = claim(conn, document_id, lease=o["lease"], max_attempts=o["max_attempts"])
    if job is None or job["version"] != version:
        return False
    _attempt(conn, job, engine, ai, o, config)
    return True


def run_due(conn, engine=None, ai=None, *, limit=100, **options):
    """Claim and run due extraction jobs until none is left; returns how many attempts ran.
    Several workers can run this at once: each takes different documents. With no available OCR
    adapter it claims nothing and returns 0. engine=None uses the configured adapter; a callable
    is the deprecated test-only path. Options as for extract(); invalid values raise TypeError or
    ValueError before anything is claimed or probed.
    Raises WorkerConnectionLost if the connection is lost during an attempt: open a new one and
    call again. The interrupted attempt stays counted and is recovered when its lease ends.
    Raises RuntimeError, before anything is claimed, if APP_ENV=test lacks its confirmation.
    Step 8 MUST call runtime_mode.check_test_mode_config() at independent worker process startup,
    before entering its worker loop (owner decision B1, 2026-11-12)."""
    o = _settings(options)
    engine, config = _engine(engine, o)
    if engine is None:
        return 0
    done = 0
    while done < limit:
        job = claim(conn, lease=o["lease"], max_attempts=o["max_attempts"])
        if job is None:
            break
        _attempt(conn, job, engine, ai, o, config)
        done += 1
    return done


def requeue(conn, document_id):
    """extraction_failed or needs_review -> extracting: a new run of automatic attempts. Resets the run's claim counter ONLY; the
    lifetime counter (extraction_lifetime_attempts) is never touched here or anywhere else."""
    with conn.transaction():
        documents.set_status(conn, document_id, "extracting")
        conn.execute("UPDATE documents SET extraction_attempts = 0, extraction_claim = NULL, "
                     "next_extraction_at = clock_timestamp() WHERE id = %s", [document_id])


# ---- manual entry and retry by the patient (slice 8.6; owner decisions D10, D12, D14, 2026-11-14)

# Retry policy: see MAX_LIFETIME_ATTEMPTS, PERMANENT_CODES and BACKOFF above, and docs/DECISIONS.md "Lifetime attempt budget".
_MANUAL_SOURCES = ("uploaded", "extracting", "extraction_failed")


class Conflict(Exception):
    """A state conflict: args[0] is the error code (not_allowed_state, extraction_in_progress or
    retry_limit_reached). Nothing was changed. Refusals are not audited (D14)."""


def _actor_fields(actor, context):
    return {"actor_id": actor.id, "actor_role": actor.role, **(context or {})}


def start_manual_entry(conn, document_id, *, actor, context=None, threshold=CONFIDENCE_THRESHOLD):
    """The patient moves a document to needs_review with every field empty, to be typed in by hand.
    Allowed from `uploaded`, from `extracting` with no live claim (also while an adapter is
    configured: D12) and from `extraction_failed`; Conflict(extraction_in_progress) while a worker
    holds a live claim, Conflict(not_allowed_state) from any other state. One transaction: the row is
    locked, the claim and due time are cleared, the `manual` row is stored and the audit entry
    `document.manual_entry` is written (an audit failure undoes everything). Returns the new version.
    The caller must already have checked that `actor` is the document's patient."""
    with conn.transaction():
        row = conn.execute(
            "SELECT patient_id, doc_type, status, extraction_claim IS NOT NULL AND next_extraction_at > clock_timestamp() "
            "FROM documents WHERE id = %s FOR UPDATE", [document_id]).fetchone()
        if row is None:
            raise LookupError("document not found")
        patient_id, doc_type, status, live = row
        if status not in _MANUAL_SOURCES:
            raise Conflict("not_allowed_state")
        if status == "extracting" and live:
            raise Conflict("extraction_in_progress")
        documents.set_status(conn, document_id, "needs_review")
        conn.execute("UPDATE documents SET extraction_claim = NULL, next_extraction_at = NULL, "
                     "updated_at = clock_timestamp() WHERE id = %s", [document_id])
        version = _next_version(conn, document_id)
        _store(conn, document_id, version, "manual", structure(SCHEMAS.get(doc_type, {}), {}, threshold), "")
        audit.append(conn, action="document.manual_entry", result="allow", patient_id=patient_id,
                     resource_type="document", resource_id=document_id, reason=f"from:{status}",
                     **_actor_fields(actor, context))
        return version


def can_reread(conn, document_id):
    """Whether retry_extraction would accept this document in review: the patient may have the paper read again."""
    row = conn.execute("SELECT status, extraction_lifetime_attempts FROM documents WHERE id = %s", [document_id]).fetchone()
    return row is not None and row[0] == "needs_review" and row[1] < MAX_LIFETIME_ATTEMPTS


def retry_extraction(conn, document_id, *, actor, context=None):
    """The patient asks for another try: extraction_failed -> extracting, a new run of automatic attempts, or
    needs_review -> extracting to have the paper read again (DECISIONS Q5c). Nothing saved is lost, and a check saved
    before the new reading can no longer be confirmed (reading_text.last_check). The worker checks the cloud opt-in again
    and audits the send. A request is NOT an attempt: only an OCR execution that actually starts is counted, in
    documents.extraction_lifetime_attempts, which this never resets. Conflict(not_allowed_state) from any other
    state; Conflict(retry_limit_reached) when the lifetime budget (MAX_LIFETIME_ATTEMPTS executions) is used up;
    Conflict(not_retryable) when the failure was permanent (PERMANENT_CODES: a retry would fail the same way).
    The row is locked, so simultaneous requests are serialised. One transaction with the audit entry
    `document.retry`. Returns how many retries the document has used, this one included."""
    with conn.transaction():
        row = conn.execute("SELECT patient_id, status, extraction_lifetime_attempts, extraction_error "
                           "FROM documents WHERE id = %s FOR UPDATE", [document_id]).fetchone()
        if row is None:
            raise LookupError("document not found")
        patient_id, status, executions, error = row
        reread = status == "needs_review"
        if status != "extraction_failed" and not reread:
            raise Conflict("not_allowed_state")
        if executions >= MAX_LIFETIME_ATTEMPTS:
            raise Conflict("retry_limit_reached")
        if error in PERMANENT_CODES:
            raise Conflict("not_retryable")
        used = conn.execute("SELECT count(*) FROM audit_logs WHERE action = 'document.retry' AND resource_id = %s "
                            "AND result = 'allow'", [document_id]).fetchone()[0]
        requeue(conn, document_id)
        audit.append(conn, action="document.retry", result="allow", patient_id=patient_id, resource_type="document",
                     resource_id=document_id, reason=f"retry {used + 1}; {executions} of {MAX_LIFETIME_ATTEMPTS} attempts used"
                     + ("; read again" if reread else ""), **_actor_fields(actor, context))
        return used + 1


def attempts_used(conn, document_id):
    """How many of the document's MAX_LIFETIME_ATTEMPTS OCR executions have been used (0 for an unknown document)."""
    row = conn.execute("SELECT extraction_lifetime_attempts FROM documents WHERE id = %s", [document_id]).fetchone()
    return row[0] if row else 0


def manual_entry(conn, document_id, *, threshold=CONFIDENCE_THRESHOLD):
    """extraction_failed -> needs_review with every field empty, to be typed in by hand. The narrow, original
    contract (no actor, no claim check, no audit entry); the patient's flow, which also covers `uploaded` and
    `extracting`, is start_manual_entry."""
    with conn.transaction():
        row = conn.execute("SELECT doc_type, status FROM documents WHERE id = %s FOR UPDATE", [document_id]).fetchone()
        if row is None:
            raise LookupError("document not found")
        if row[1] != "extraction_failed":
            raise ValueError("manual_entry() is for a failed extraction; use start_manual_entry()")
        documents.set_status(conn, document_id, "needs_review")
        _store(conn, document_id, _next_version(conn, document_id), "manual",
               structure(SCHEMAS.get(row[0], {}), {}, threshold), "")


def latest(conn, document_id):
    """The newest extraction of a document, decrypted, or None. `raw_text` is '' once the document is
    verified or rejected (it is deleted then; `raw_text_available` says which case). Raises
    extraction_crypto.Undecryptable, never returns garbage, if the key is wrong. `printed_name_check`
    is advisory only (see name_check). Raises SchemaVersionError, before decrypting anything, for a row whose schema
    version is missing (every row written before the column, so every row from before D2) or not supported."""
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT e.id, e.version, e.engine, e.fields, e.raw_text, e.raw_text_sha256, e.schema_version, e.created_at, "
        "d.patient_id FROM extractions e JOIN documents d ON d.id = e.document_id "
        "WHERE e.document_id = %s ORDER BY e.version DESC LIMIT 1", [document_id]).fetchone()
    if row is None:
        return None
    check_schema_version(row["schema_version"])
    fields = extraction_crypto.open_fields(row["fields"])
    if row["raw_text_sha256"] is None:  # written before D2: plain, in the row
        raw_text, available = row["raw_text"], True
    else:
        token = conn.execute("SELECT ciphertext FROM extraction_raw_texts WHERE extraction_id = %s", [row["id"]]).fetchone()
        raw_text = extraction_crypto.open_text(token[0]) if token else ""
        # nothing read means nothing stored (and nothing to delete); otherwise a missing row means it was deleted
        available = token is not None or row["raw_text_sha256"] == extraction_crypto.sha256("")
    return {"version": row["version"], "engine": row["engine"], "fields": fields, "raw_text": raw_text,
            "raw_text_available": available, "created_at": row["created_at"],
            "printed_name_check": name_check(conn, row["patient_id"], fields)}


def name_check(conn, patient_id, fields):
    """ADVISORY flag for M3, never a block: "same_after_normalisation" if the printed patient name equals the
    registered name after NFC, case-folding and collapsing spaces; "not_the_same" if it differs (a different
    spelling or script also differs: that is why it is only a flag); "not_checked" if no printed name was
    accepted. Transliteration, titles and spelling variants are NOT handled."""
    printed = fields.get("printed_patient_name") if isinstance(fields, dict) else None
    if not (isinstance(printed, dict) and printed.get("value")):
        return "not_checked"
    row = conn.execute("SELECT name_enc FROM patients WHERE id = %s", [patient_id]).fetchone()
    if row is None:
        return "not_checked"
    from swasthyoid import pii

    def norm(text):
        return " ".join(unicodedata.normalize("NFC", text).casefold().split())

    return "same_after_normalisation" if norm(printed["value"]) == norm(pii.decrypt(row[0])) else "not_the_same"
