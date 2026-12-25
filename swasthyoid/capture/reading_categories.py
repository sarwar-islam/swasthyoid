"""Known categories of a document reading (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md 2.1). Data only.

A reading may hold any category: an unknown one is stored as written and shown under "other". Adding a category is one
entry here, not a change to the reading, the validator or the tables. `legacy` names what a verified item becomes at
confirm (plan 2.4); None means it stays in the verified reading only (D7 Q4 for diagnosis and symptom).
"""
CATEGORIES = {
    "date": {"legacy": "prescription_date"},
    "admission": {"legacy": "admission_date"},
    "doctor": {"legacy": "prescriber"},
    "facility": {"legacy": "facility_name"},
    "symptom": {"legacy": None},
    "diagnosis": {"legacy": None},
    "medication": {"legacy": "medications"},
    "investigation": {"legacy": None},
    "advice": {"legacy": "advice_text"},
    "follow_up": {"legacy": "follow_up"},
    "allergy": {"legacy": "allergy_text"},
    "patient": {"legacy": None},
    "other": {"legacy": None},
    "unread": {"legacy": None},  # bits nobody could read: shown apart, not part of the text the patient saves
}
# Every medicine keeps all of these; an unwritten one is "not_mentioned", never guessed, and no reminder is inferred from it.
# quantity is the total amount supplied, not how to take it: it stays in the reading and is never mapped to an event.
MEDICATION_ATTRIBUTES = ("dose", "quantity", "frequency", "duration", "route", "timing", "food_instruction",
                         "special_instruction")
ITEM_STATUSES = ("present", "illegible", "ambiguous", "conflicting")
ATTRIBUTE_STATUSES = ("present", "not_mentioned", "illegible", "ambiguous", "conflicting", "not_applicable")


def group(category):
    """The category a page shows an item under: itself if known, else "other"."""
    return category if category in CATEGORIES else "other"
