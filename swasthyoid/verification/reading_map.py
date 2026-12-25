"""Verified reading items -> the document type's check fields (docs/PRESCRIPTION_READING_PLAN.md 2.4, DECISIONS Q5a).

Deterministic and as written: words are copied, joined with "; " when several items share one field, never coded,
interpreted or completed. The result goes through the unchanged review.clean() and review.events_for(), so reminders,
safety checks, the emergency allergy list, the timeline and the doctor view read exactly what a field check gives them.
The document date is used only when exactly one date item is left and it parses (from its mechanical normalisation or
its text): with several, the code never picks one, and confirm asks for the date (date_required) until the patient keeps
one. A follow-up without a parsable date is advice text.
Diagnosis and symptoms are not mapped at all: they stay only in the sealed verified reading (D7 Q4, R5), so no event code
can reach them. Only fields the document type's schema has are returned.
"""
from swasthyoid.capture import extraction
from swasthyoid.verification.review import DATE_FIELD

_DOSE_PARTS = ("dose", "frequency", "route", "timing", "food_instruction", "special_instruction")


def _date(item):
    for text in (item.get("normalized"), item.get("original_text")):
        if not text:  # no normalisation (or the patient edited the text): try the written text next
            continue
        try:
            return extraction.parse("date", text)
        except ValueError:
            continue
    return None


def _written(item, name):
    a = (item.get("attributes") or {}).get(name) or {}
    return a.get("original_text") if a.get("status") != "not_mentioned" else None


def _join(texts):
    texts = [t for t in texts if t]
    return "; ".join(texts) or None


def to_fields(doc_type, items):
    by = {}
    for item in items:
        by.setdefault(item["category"], []).append(item)
    text = lambda item: item.get("original_text") or item.get("label")  # noqa: E731
    follow = [(i, _date(i)) for i in by.get("follow_up", [])]
    doctors = by.get("doctor", [])
    registration = [i for i in doctors if any(w in f"{i.get('label') or ''} {text(i) or ''}".lower() for w in ("reg", "bmdc"))]
    out = {
        DATE_FIELD.get(doc_type, ""): _date(by["date"][0]) if len(by.get("date", [])) == 1 else None,
        "prescriber_name": next((text(i) for i in doctors if i not in registration), None),
        "prescriber_registration": next((text(i) for i in registration), None) or next(
            (r for i in doctors if (r := _written(i, "registration"))), None),
        "admission_date": _date(by["admission"][0]) if len(by.get("admission", [])) == 1 else None,
        "facility_name": next((text(i) for i in by.get("facility", [])), None),
        "lab_name": next((text(i) for i in by.get("facility", [])), None),
        "allergy_text": _join(text(i) for i in by.get("allergy", [])),
        "advice_text": _join([text(i) for i in by.get("advice", [])] + [text(i) for i, d in follow if not d]),
        "follow_up_date": next((d for _, d in follow if d), None),
        "medications": [{k: v for k, v in {
            "name_as_written": i.get("label") or i.get("original_text"),
            "strength": _written(i, "strength"), "form": _written(i, "form"),
            "dose_instruction": _join(_written(i, p) for p in _DOSE_PARTS),
            "duration": _written(i, "duration")}.items() if v} for i in by.get("medication", [])],
        "tests": [{k: v for k, v in {
            "test_name": i.get("label") or i.get("original_text"), "result": _written(i, "result"),
            "unit": _written(i, "unit"), "reference_range": _written(i, "reference_range")}.items() if v}
            for i in by.get("investigation", [])],
    }
    spec = extraction.SCHEMAS.get(doc_type, {})
    return {k: v for k, v in out.items() if k in spec and v not in (None, [])}
