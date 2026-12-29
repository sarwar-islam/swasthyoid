"""Strict, versioned technical shapes of the M6 rule definitions the engine runs (P3; owner decision D5, 2026-11-17).

A shape says only where the clinical reviewer's content goes. It holds no clinical content: no drug, pair, allergen or
severity is named here, and none is seeded. Every name a definition holds is the reviewer's, compared by normalised
equality (case, spacing and Bangla digits aside). REVIEWER-PENDING: the clinical reviewer confirms these shapes (FRD Q7).

  schema 1, ddi:       {"schema": 1, "ingredients": [a, b]}              two different ingredient names
  schema 1, allergy:   {"schema": 1, "allergen_terms": [...], "ingredients": [...]}
  schema 1, duplicate: {"schema": 1, "ingredients": [...]}
Each of these needs a severity (an alert always carries one). Other rule types keep the B5 shape checks; drug_disease and
class_lookback have no shape yet and cannot run (D2, D4).

M13 home vitals (P6; owner decisions V1-V3, 2026-11-17). The shapes name what a rule applies to; every number in them is
the clinical reviewer's (or, for a threshold, the treating doctor's per-patient value, B6), never a default here:
  schema 1, vital_threshold:   {"schema": 1, "vital_type", "unit", "component" (bp only), "contexts": [...],
                                "comparison": "at_or_above" | "at_or_below", "level": "flagged" | "critical"}
  schema 1, vital_plausibility: {"schema": 1, "vital_type", "unit", "component" (bp only), "at_least": n, "at_most": n}
"""
import math
import re
from datetime import date
from urllib.parse import urlsplit

from swasthyoid.capture.drugmatch import normalize

SCHEMA = 1
MAX_TERMS, MAX_TERM = 200, 200  # engineering limits, not clinical values
KEYS = {"ddi": ("ingredients",), "allergy": ("allergen_terms", "ingredients"), "duplicate": ("ingredients",)}
ENGINE_TYPES = tuple(KEYS)


class Invalid(Exception):
    """The definition does not fit its type's shape."""


def _names(value, exactly=None):
    if not (isinstance(value, list) and 0 < len(value) <= MAX_TERMS):
        raise Invalid()
    if not all(isinstance(v, str) and 0 < len(normalize(v)) <= MAX_TERM for v in value):
        raise Invalid()
    names = frozenset(normalize(v) for v in value)
    if len(names) != len(value) or (exactly is not None and len(names) != exactly):
        raise Invalid()
    return names


def parse(rule_type, severity, definition):
    """The normalised content of an engine rule: {key: frozenset}. Raises Invalid when it does not fit."""
    if rule_type not in KEYS or severity is None or not isinstance(definition, dict):
        raise Invalid()
    if definition.get("schema") != SCHEMA or isinstance(definition.get("schema"), bool):
        raise Invalid()
    if set(definition) != {"schema", *KEYS[rule_type]}:
        raise Invalid()
    return {k: _names(definition[k], 2 if rule_type == "ddi" else None) for k in KEYS[rule_type]}


# The web app's existing vocabulary (owner decision V2): units and measurement contexts per vital, the parts of a BP reading.
# Pulse and weight (owner, 2026-12-25) have no approved rule: such a reading is kept and stays "not evaluated".
VITALS = {"bp": {"units": ("mmHg",), "contexts": ("home", "resting"), "components": ("systolic", "diastolic")},
          "glucose": {"units": ("mmol/L", "mg/dL"), "contexts": ("fasting", "post_meal", "random"), "components": ()},
          "pulse": {"units": ("bpm",), "contexts": ("home", "resting"), "components": ()},
          "weight": {"units": ("kg",), "contexts": ("home",), "components": ()}}
VITAL_RULE_TYPES = ("vital_threshold", "vital_plausibility")
_VITAL_KEYS = {"vital_threshold": ("contexts", "comparison", "level"), "vital_plausibility": ("at_least", "at_most")}


def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) and v > 0


def parse_vital(rule_type, definition):
    """The content of a vital rule as a dict, or Invalid. A unit that does not fit the vital raises Invalid("unit")."""
    if rule_type not in _VITAL_KEYS or not isinstance(definition, dict):
        raise Invalid()
    vital = VITALS.get(definition.get("vital_type"))
    if vital is None or definition.get("unit") not in vital["units"]:
        raise Invalid("unit")  # what it applies to does not fit: the B5 code invalid_vital_threshold
    keys = {"schema", "vital_type", "unit", *_VITAL_KEYS[rule_type]} | ({"component"} if vital["components"] else set())
    if definition.get("schema") != SCHEMA or isinstance(definition.get("schema"), bool) or set(definition) != keys:
        raise Invalid()
    if vital["components"] and definition["component"] not in vital["components"]:
        raise Invalid()
    if rule_type == "vital_threshold":
        contexts = definition["contexts"]
        if not (isinstance(contexts, list) and contexts and len(set(contexts)) == len(contexts)
                and all(c in vital["contexts"] for c in contexts)):
            raise Invalid()
        if definition["comparison"] not in ("at_or_above", "at_or_below") or definition["level"] not in ("flagged", "critical"):
            raise Invalid()
    elif not (_number(definition["at_least"]) and _number(definition["at_most"]) and definition["at_least"] < definition["at_most"]):
        raise Invalid()
    return {**definition, "component": definition.get("component")}


# M7 triage guide (primary care, 2026-12-22). Where the reviewer's symptom guide goes; no symptom, question, warning sign or
# department is named or seeded here. REVIEWER-PENDING: the clinical reviewer confirms this shape (FRD Q7).
#   schema 1, triage_guide: {"schema": 1, "terms": [...], "questions": [{"en", "bn", "warning": bool}, ...],
#                            "department": {"en", "bn"}}
# `terms`: words in the patient's first message that pick this guide. A `warning` question moves on only on a plain "no".
# The rule's own explanation (en, bn) is the reason shown with the department.
MAX_QUESTIONS, MAX_TEXT = 10, 500  # engineering limits, not clinical values


def _text(v):
    return isinstance(v, str) and v.strip() and len(v) <= MAX_TEXT


def parse_triage(definition):
    """{terms: [casefolded], questions: [{en, bn, warning}], department: {en, bn}}. Raises Invalid when it does not fit."""
    if not isinstance(definition, dict) or definition.get("schema") != SCHEMA or isinstance(definition.get("schema"), bool):
        raise Invalid()
    if set(definition) != {"schema", "terms", "questions", "department"}:
        raise Invalid()
    terms, questions, department = definition["terms"], definition["questions"], definition["department"]
    if not isinstance(terms, list) or not 0 < len(terms) <= MAX_TERMS or not all(
            isinstance(t, str) and t.strip() and len(t) <= MAX_TERM for t in terms):
        raise Invalid()
    if not isinstance(questions, list) or not 0 < len(questions) <= MAX_QUESTIONS or not all(
            isinstance(q, dict) and set(q) == {"en", "bn", "warning"} and _text(q["en"]) and _text(q["bn"])
            and isinstance(q["warning"], bool) for q in questions):
        raise Invalid()
    if not isinstance(department, dict) or set(department) != {"en", "bn"} or not all(_text(v) for v in department.values()):
        raise Invalid()
    return {"terms": [t.strip().casefold() for t in terms], "questions": questions, "department": department}


# What patients read as the reviewer wrote it (6.3). It is no rule: nothing is decided with it, so it can also be withdrawn (registry.py).
CONTENT_TYPES = ("first_aid", "vaccine_schedule")
MAX_STEPS, MAX_DOSES = 30, 100
AGE_UNITS = ("days", "weeks", "months", "years")


def _both(value):
    return isinstance(value, dict) and set(value) == {"en", "bn"} and all(_text(v) for v in value.values())


def _source(value):
    """Where the content is from: {"name", "date": "YYYY-MM-DD", "url": an https address or None}."""
    if not isinstance(value, dict) or set(value) != {"name", "date", "url"} or not _text(value["name"]):
        raise Invalid()
    try:
        ok = date.fromisoformat(value["date"]).isoformat() == value["date"]
    except (TypeError, ValueError):
        ok = False
    url = value["url"]
    if not ok or not (url is None or isinstance(url, str) and len(url) <= 500 and urlsplit(url).scheme == "https" and urlsplit(url).hostname):
        raise Invalid()


def _dose(d):
    if not isinstance(d, dict) or set(d) != {"id", "vaccine", "dose", "age"} or not _both(d["vaccine"]) or not _both(d["dose"]):
        return False
    age = d["age"]
    return isinstance(d["id"], str) and re.fullmatch(r"[a-z0-9-]{1,40}", d["id"]) is not None and isinstance(age, dict) and set(age) == {"unit", "value"} \
        and age["unit"] in AGE_UNITS and type(age["value"]) is int and 0 <= age["value"] <= 1200  # an engineering limit


def parse_content(rule_type, definition):
    """Raises Invalid when the content does not fit:
      schema 1, first_aid: {"schema": 1, "title": {en, bn}, "steps": [{en, bn}, ...], "source": {name, date, url}}
      schema 1, vaccine_schedule: {"schema": 1, "doses": [{"id", "vaccine": {en, bn}, "dose": {en, bn}, "age": {"unit", "value"}}, ...], "source"}
    A dose keeps its id from one version to the next: what patients recorded points at it."""
    if not isinstance(definition, dict) or definition.get("schema") != SCHEMA or isinstance(definition.get("schema"), bool):
        raise Invalid()
    if rule_type == "vaccine_schedule":
        doses = definition.get("doses")
        if set(definition) != {"schema", "doses", "source"} or not isinstance(doses, list) or not 0 < len(doses) <= MAX_DOSES or not all(_dose(d) for d in doses) \
                or len({d["id"] for d in doses}) != len(doses):
            raise Invalid()
        return _source(definition["source"])
    if set(definition) != {"schema", "title", "steps", "source"} or not _both(definition["title"]):
        raise Invalid()
    if not isinstance(definition["steps"], list) or not 0 < len(definition["steps"]) <= MAX_STEPS or not all(_both(x) for x in definition["steps"]):
        raise Invalid()
    _source(definition["source"])
