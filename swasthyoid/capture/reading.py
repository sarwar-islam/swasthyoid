"""The dynamic reading of a whole document (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md 2.1-2.2).

A reading is what a vision model found on the page: only items that are there (no empty, pre-made boxes), each with its
original text, a mechanical normalisation or none, its page and a status, plus a plain bn/en summary for the patient's
review page only (FRD invariant 3 exception, R4). validate() is deterministic code, never a model: it refuses a malformed
reading, drops a bad item with its reason, and strips any value it cannot tie to the written text (a false inference).
Nothing here is a verified record: a reading reaches events only through the patient's confirm (M3).
"""
import re
from collections import Counter
from uuid import uuid4

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from swasthyoid.capture import extraction_crypto
from swasthyoid.capture.reading_categories import ATTRIBUTE_STATUSES, ITEM_STATUSES, MEDICATION_ATTRIBUTES

VERSION = "reading/1"
MAX_ITEMS = 200
MAX_TEXT = 2000
_BANGLA_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_NUMBER = re.compile(r"\d+")
_ITEM_ID = re.compile(r"[A-Za-z0-9_-]{1,40}")
# A number right before a unit of time ("০১ মাস", "7 days"); "১০টি দিন" (give 10) is not one.
_TIME_SPAN = re.compile(r"\d\s*(?:দিন|সপ্তাহ|মাস|বছর|day|week|month|year)", re.IGNORECASE)


PROMPT_VERSION = "reading-prompt/4"
PROMPT = (
    "You read photos of one medical document from Bangladesh (a prescription, lab report or discharge paper). It may be "
    "printed or handwritten, in Bangla, English or both, in any layout. List ONLY what is written on it; never add, "
    "guess, correct, translate or complete anything. Answer with one JSON object: "
    '{"summary": {"bn": "...", "en": "..."}, "items": [ITEM, ...]}. '
    'ITEM is {"category": one of date, doctor, facility, patient, symptom, diagnosis, medication, investigation, advice, '
    'follow_up, allergy, other (or a new short word if none fits), "label": a short name as written, '
    '"original_text": the exact text as written, "normalized": null unless the only change is Bangla digits to 0-9 or a '
    'date to YYYY-MM-DD, "status": present, illegible, ambiguous or conflicting, "source": {"page": the photo number '
    'from 1}, "attributes": {...}}. '
    "For each medication, attributes has exactly dose, quantity, frequency, duration, route, timing, food_instruction and "
    'special_instruction, each {"original_text", "normalized", "status"}; a part that is not written has '
    'original_text null and status "not_mentioned". dose is how much to take each time; quantity is the total amount to supply '
    '(such as a bottle size or a number of tablets to dispense), never a dose. If it is not clear which of the two an amount '
    'is, put it in quantity with status ambiguous. A strength such as 500 mg is not a quantity. A length of time, such as '
    "7 days, ০৭ দিন or ০১ মাস, is always duration, never quantity. A medicine listed only as past use, such as under Drug "
    "History, is category other, not medication. Keep instructions such as 1+0+1, SOS, continue, চলবে or "
    "প্রয়োজনমতো exactly as written. One item per medicine, test, symptom, advice line or other piece of information, "
    "in page order. Use the category date ONLY for the date the document itself was written or issued (at most one); "
    "any other date, such as a form edition, print, expiry or manufacture date, is category other with its label. "
    "The summary is 2 to 4 plain sentences in Bangla (bn) and English (en) that only restate the items: "
    "no diagnosis, advice or opinion of your own, and no number that is not in an item."
)


# Pass 1 only, for a second, independent reading of the original photos (DECISIONS Q5b): the words, not their meaning.
# capture/structuring.py does pass 2 for both readers, so a difference between them is a difference in what was read.
TRANSCRIBE_VERSION = "transcribe-prompt/1"
TRANSCRIBE = (
    "You copy text from photos of one medical prescription from Bangladesh, printed or handwritten, in Bangla, English or "
    "both. Write down every line exactly as it is written: same letters, same script, same digits (keep ০-৯ as ০-৯ and 0-9 as "
    "0-9), same units and abbreviations, one line per written line. Do not translate, correct, complete, explain or leave out "
    "anything. Where you cannot read a word or a number, write [?] in its place; never guess a dose. Keep the reading order: "
    "the header first, then the left column from top to bottom, then the right column (Rx) from top to bottom, then the foot. "
    'Answer with one JSON object only: {"pages": [{"page": 1, "lines": ["...", "..."]}]}, one entry per photo, in order.'
)


class ReadingInvalid(Exception):
    """The reading as a whole is malformed; args[0] is a fixed reason code, never document content."""


def transcribed(raw, pages):
    """A transcription answer as an OCR result (capture/ocr.py's shape, without boxes or confidence: the model gives none).
    A page the model left out is empty. ReadingInvalid when it is not a transcription or holds no text at all."""
    given = raw.get("pages") if isinstance(raw, dict) else None
    if not isinstance(given, list) or not all(isinstance(p, dict) and isinstance(p.get("lines"), list) for p in given):
        raise ReadingInvalid("no_lines")
    out = [{"page_number": n, "items": []} for n in range(1, pages + 1)]
    for index, page in enumerate(given[:pages]):
        n = page.get("page")
        n = n if isinstance(n, int) and not isinstance(n, bool) and 1 <= n <= pages else index + 1
        out[n - 1]["items"] += [{"text": line.strip()[:MAX_TEXT]} for line in page["lines"][:MAX_ITEMS]
                                if isinstance(line, str) and line.strip()]
    if not any(p["items"] for p in out):
        raise ReadingInvalid("no_lines")
    return {"pages": out}


def _numbers(text):
    """The numbers written in text, by value (Bangla digits read too): "০১ মাস" -> {1}."""
    return {int(n) for n in _NUMBER.findall((text or "").translate(_BANGLA_DIGITS))}


def _text(value):
    if value is None:
        return None
    if not isinstance(value, str) or len(value) > MAX_TEXT:
        raise ValueError("too_long" if isinstance(value, str) else "not_text")
    return value.strip() or None


def _inferred(normalized, original):
    """True when the normalisation holds a number, or a number more often, than the original text (1+1+1 from ১+০+১).
    Order is free, so a date written 10/05/2018 may become 2018-05-10."""
    def counted(text):
        return Counter(int(n) for n in _NUMBER.findall((text or "").translate(_BANGLA_DIGITS)))
    return bool(counted(normalized) - counted(original))


def _attribute(raw, path, item_id, stripped):
    raw = raw if isinstance(raw, dict) else {}
    original, normalized = _text(raw.get("original_text")), _text(raw.get("normalized"))
    status = raw.get("status") if raw.get("status") in ATTRIBUTE_STATUSES else ("present" if original else "not_mentioned")
    if original is None and status == "present":
        status, normalized = "not_mentioned", None  # "present" with nothing written is not present
    if original is not None and status in ("not_mentioned", "not_applicable"):
        status = "ambiguous"  # text and "not written" contradict each other; the patient decides
    if normalized is not None and (original is None or _inferred(normalized, original)):
        stripped.append({"item": item_id, "path": f"{path}.normalized", "reason": "false_inference"})
        normalized = None
    return {"original_text": original, "normalized": normalized, "status": status}


def _source(raw, pages):
    raw = raw if isinstance(raw, dict) else {}
    page = raw.get("page", 1 if pages == 1 else None)
    if isinstance(page, bool) or not isinstance(page, int) or not 1 <= page <= pages:
        raise ValueError("bad_page")
    box = raw.get("box")
    ok = (isinstance(box, list) and len(box) == 4 and all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in box))
    return {"page": page, "box": box if ok else None}  # a box is approximate and optional (plan 2.1)


def _item(raw, item_id, pages, stripped):
    if not isinstance(raw, dict):
        raise ValueError("not_an_object")
    category = raw.get("category")
    if not isinstance(category, str) or not category.strip():
        raise ValueError("no_category")
    status = raw.get("status", "present")
    if status not in ITEM_STATUSES:
        raise ValueError("bad_status")
    original, label = _text(raw.get("original_text")), _text(raw.get("label"))
    if original is None and not (status == "illegible" and label):
        raise ValueError("no_text")
    normalized = _text(raw.get("normalized"))
    if normalized is not None and (original is None or _inferred(normalized, original)):
        stripped.append({"item": item_id, "path": "normalized", "reason": "false_inference"})
        normalized = None
    out = {"id": item_id, "category": category.strip().lower(), "label": label, "original_text": original or "",
           "normalized": normalized, "status": status, "source": _source(raw.get("source"), pages)}
    attributes = raw.get("attributes") if isinstance(raw.get("attributes"), dict) else {}
    names = list(MEDICATION_ATTRIBUTES) if out["category"] == "medication" else []
    names += [n for n in attributes if isinstance(n, str) and n not in names]
    out["attributes"] = {n: _attribute(attributes.get(n), f"attributes.{n}", item_id, stripped) for n in names}
    return out


def _summary(raw, items, stripped):
    if raw is None:
        return None
    if not isinstance(raw, dict) or not all(isinstance(raw.get(k), (str, type(None))) for k in ("bn", "en")):
        raise ReadingInvalid("bad_summary")
    written = set()
    for i in items:
        written |= _numbers(i["original_text"]) | _numbers(i["label"]) | _numbers(i["normalized"])
        for a in i["attributes"].values():
            written |= _numbers(a["original_text"]) | _numbers(a["normalized"])
    # shortcut: only numbers (doses, dates, strengths) are checked; a medicine name in the summary is not, the patient's check is
    if any(_numbers(raw.get(k)) - written for k in ("bn", "en")):
        stripped.append({"path": "summary", "reason": "unsupported_number"})
        return None
    texts = {k: (raw.get(k) or "").strip()[:MAX_TEXT] for k in ("bn", "en")}
    return texts if any(texts.values()) else None


def validate(raw, *, pages, from_ai=True):
    """The checked reading: {"version", "summary", "items", "dropped", "stripped"}. Raises ReadingInvalid when the reading
    is not a reading at all; a bad item is dropped (with its index and a reason code), never stored half-checked.
    An AI quantity that reads as a length of time is marked ambiguous for the patient, never moved; with from_ai=False (the
    patient's own items) their status stands."""
    if not isinstance(raw, dict) or not isinstance(raw.get("items"), list):
        raise ReadingInvalid("no_items")
    items, dropped, stripped = [], [], []
    for index, got in enumerate(raw["items"][:MAX_ITEMS]):
        try:
            items.append(_item(got, f"i{len(items) + 1}", pages, stripped))
        except ValueError as reason:
            dropped.append({"index": index, "reason": reason.args[0]})
    for item in items if from_ai else []:
        quantity = item["attributes"].get("quantity")
        if quantity and quantity["status"] == "present" and _TIME_SPAN.search(quantity["original_text"]):
            quantity["status"] = "ambiguous"
    return {"version": VERSION, "summary": _summary(raw.get("summary"), items, stripped), "items": items,
            "dropped": dropped, "stripped": stripped}


def check_items(items, *, pages):
    """The patient's checked items, validated like a reading but strictly: a bad item is refused, never dropped
    (ReadingInvalid("invalid_item", "items[<index>]")). Returns the items in their stored form. An item keeps the id it
    was sent with (the AI's id, or the page's id for an added one), so confirm can record what changed per item; an item
    without one gets "p<n>"."""
    if not isinstance(items, list):
        raise ReadingInvalid("invalid_item", "items")
    checked = validate({"items": items}, pages=pages, from_ai=False)
    if checked["dropped"] or len(checked["items"]) != len(items):
        raise ReadingInvalid("invalid_item", f"items[{checked['dropped'][0]['index'] if checked['dropped'] else MAX_ITEMS}]")
    seen = set()
    for n, (got, sent) in enumerate(zip(checked["items"], items)):
        item_id = sent.get("id", f"p{n + 1}")
        if not isinstance(item_id, str) or not _ITEM_ID.fullmatch(item_id) or item_id in seen:
            raise ReadingInvalid("invalid_item", f"items[{n}].id")
        got["id"] = item_id
        seen.add(item_id)
    return checked["items"]


def store(conn, document_id, checked, *, provider, model, prompt_version):
    """A new append-only, sealed version of the document's reading. Returns the version."""
    version = conn.execute("SELECT coalesce(max(version), 0) + 1 FROM document_readings WHERE document_id = %s",
                           [document_id]).fetchone()[0]
    conn.execute(
        "INSERT INTO document_readings (id, document_id, version, provider, model, prompt_version, validator_version, "
        "reading) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)",
        [uuid4(), document_id, version, provider, model, prompt_version, checked["version"],
         Jsonb(extraction_crypto.seal_fields(checked))])
    return version


def latest(conn, document_id):
    """The newest reading of a document with its provenance, opened; None when it has none, or when the paper was read again
    since and that gave none: an old reading is never shown as the new one."""
    row = conn.cursor(row_factory=dict_row).execute(
        "SELECT version, provider, model, prompt_version, validator_version, reading, created_at FROM document_readings r "
        "WHERE document_id = %s AND NOT EXISTS (SELECT 1 FROM extractions e WHERE e.document_id = r.document_id "
        "AND e.created_at > r.created_at) ORDER BY version DESC LIMIT 1", [document_id]).fetchone()
    if row is None:
        return None
    return {**row, "reading": extraction_crypto.open_fields(row["reading"])}
