"""The patient's record as one FHIR R4 file, for other health software (owner decision 2026-12-26; GET /me/export/fhir).

A Bundle of type `collection`, built from the patient's own current entries. It says what the record holds and no more:
- Names, results and doses are text as written. The only codes are the unit and the LOINC code of a home blood pressure, pulse and
  weight, where the reading's own type says which one it is. Nothing is matched to a drug, a test or a disease code.
- Every entry says in `meta.tag` whether it was checked against a paper or only reported by the patient.
- Left out: prescriptions, visits, admissions, discharges and follow-up dates (FHIR asks for facts about them that are not recorded)
  and the photos. The full JSON export has the first ones. A diagnosis read from a paper is never an entry (D7 Q4), so none is here.
- It is not an International Patient Summary, which needs coded sections.
"""
import re

from swasthyoid.summary.build import stated_date

SYSTEM = "https://swasthyoid.vercel.app/fhir"  # only names our own identifiers and tags; nothing is served there
TERMS = "http://terminology.hl7.org/CodeSystem"
GENDER = {"M": "male", "F": "female"}
VITAL = {  # vital type: (LOINC code, name, UCUM unit)
    "systolic": ("8480-6", "Systolic blood pressure", "mm[Hg]"), "diastolic": ("8462-4", "Diastolic blood pressure", "mm[Hg]"),
    "pulse": ("8867-4", "Heart rate", "/min"), "weight": ("29463-7", "Body weight", "kg")}
_NUMBER = re.compile(r"[0-9]+(\.[0-9]+)?")


def _text(*values):
    return " · ".join(v for v in values if v)


def _coded(system, code, display=None):
    return {"coding": [{"system": system, "code": code, **({"display": display} if display else {})}]}


def _number(text):
    return float(text) if "." in text else int(text)


def _quantity(part, text, unit):
    code, _, ucum = VITAL[part]
    return {"value": _number(text), "unit": unit, "system": "http://unitsofmeasure.org", "code": ucum}


def _medicine(name, dose, day):
    return {"resourceType": "MedicationStatement", "status": "unknown", "medicationCodeableConcept": {"text": name}, "dateAsserted": day,
            **({"dosage": [{"text": dose}]} if dose else {})}


def _allergy(text, day):
    # FHIR asks for a clinical status with every allergy that is not a mistake: "active" says only that the record still holds it
    return {"resourceType": "AllergyIntolerance", "clinicalStatus": _coded(f"{TERMS}/allergyintolerance-clinical", "active"),
            "verificationStatus": _coded(f"{TERMS}/allergyintolerance-verification", "unconfirmed"), "code": {"text": text}, "recordedDate": day}


def _lab(p, day):
    result, unit = p.get("result") or "", p.get("unit")
    value = {"valueQuantity": {"value": _number(result), "unit": unit}} if unit and _NUMBER.fullmatch(result) else \
        {"valueString": _text(result, unit)} if result else {}
    return {"resourceType": "Observation", "status": "unknown", "category": [_coded(f"{TERMS}/observation-category", "laboratory")],
            "code": {"text": p["test_name"]}, "effectiveDateTime": day, **value,
            **({"referenceRange": [{"text": p["reference_range"]}]} if p.get("reference_range") else {})}


def _vital(p):
    kind, value, unit = p["vital_type"], p["value"], p["unit"]
    out = {"resourceType": "Observation", "status": "final", "effectiveDateTime": p["measured_at"], "note": [{"text": f"Context: {p['context']}"}]}
    if kind == "glucose":  # which sample and which code it is, nobody recorded
        return {**out, "code": {"text": "Blood glucose, home reading"}, "valueQuantity": {"value": _number(value), "unit": unit}}
    out["category"] = [_coded(f"{TERMS}/observation-category", "vital-signs", "Vital Signs")]
    if kind == "bp":
        return {**out, "code": _coded("http://loinc.org", "85354-9", "Blood pressure panel"), "component": [
            {"code": _coded("http://loinc.org", *VITAL[part][:2]), "valueQuantity": _quantity(part, v, unit)}
            for part, v in zip(("systolic", "diastolic"), value.split("/"))]}
    return {**out, "code": _coded("http://loinc.org", *VITAL[kind][:2]), "valueQuantity": _quantity(kind, value, unit)}


def _vaccination(p, day):
    return {"resourceType": "Immunization", "status": "completed", "vaccineCode": {"text": p["name_as_written"]}, "occurrenceDateTime": day,
            "primarySource": False, **({"location": {"display": p["facility_name"]}} if p.get("facility_name") else {}),
            **({"protocolApplied": [{"doseNumberString": p["dose_label"]}]} if p.get("dose_label") else {})}


def _symptom(p, day):
    severity = [{"code": {"text": "How bad it is from 0 to 10, in the patient's own judgement"}, "valueInteger": int(p["severity"].split("/")[0])}] \
        if p.get("severity") else []
    return {"resourceType": "Observation", "status": "final", "code": {"text": "Symptom in the patient's own words"}, "effectiveDateTime": day,
            "valueString": p["symptom_text"], **({"component": severity} if severity else {})}


def _own_history(p, day):
    text, since = p["history_text"], p.get("since_text")
    kind = p["history_kind"]
    if kind == "allergy":
        return {**_allergy(text, day), **({"onsetString": since} if since else {})}
    if kind == "condition":
        return {"resourceType": "Condition", "verificationStatus": _coded(f"{TERMS}/condition-ver-status", "unconfirmed"),
                "code": {"text": text}, "recordedDate": day, **({"onsetString": since} if since else {})}
    if kind == "operation":
        return {"resourceType": "Procedure", "status": "completed", "code": {"text": text}, **({"performedString": since} if since else {})}
    if kind == "medicine":
        return {**_medicine(text, None, day), **({"note": [{"text": f"Since: {since}"}]} if since else {})}
    return {"resourceType": "FamilyMemberHistory", "status": "partial", "date": day, "relationship": {"text": "Not stated apart from the condition"},
            "condition": [{"code": {"text": text}, **({"note": [{"text": f"Since: {since}"}]} if since else {})}]}


def _resource(event):
    """The FHIR resource of one entry without its patient, or None for a type (or an entry without a name) that is left out."""
    p, day, kind = event["payload"], stated_date(event), event["event_type"]
    if kind == "medication" and p.get("name_as_written"):
        return _medicine(_text(p["name_as_written"], p.get("strength"), p.get("form")), _text(p.get("dose_instruction"), p.get("duration")), day)
    if kind == "allergy" and p.get("allergy_text"):
        return _allergy(p["allergy_text"], day)
    if kind == "lab_result" and p.get("test_name"):
        return _lab(p, day)
    make = {"vital_reading": lambda: _vital(p), "vaccination": lambda: _vaccination(p, day), "symptom": lambda: _symptom(p, day),
            "own_history": lambda: _own_history(p, day)}.get(kind)
    return make and make()


def bundle(profile, events, at):
    """`profile`: the patient's own GET /me; `events`: their current entries that a timeline may show; `at`: when it is made."""
    me = f"urn:uuid:{profile['id']}"
    patient = {"resourceType": "Patient", "id": str(profile["id"]),
               "identifier": [{"system": f"{SYSTEM}/health-id", "value": profile["health_id"]}], "name": [{"text": profile["name"]}],
               "gender": GENDER.get(profile["sex"], "unknown"), **({"birthDate": profile["dob"].isoformat()} if profile["dob"] else {})}
    entries = [{"fullUrl": me, "resource": patient}]
    for e in events:
        resource = _resource(e)
        if resource is None:
            continue
        kind = resource.pop("resourceType")
        whose = "patient" if kind in ("AllergyIntolerance", "Immunization", "FamilyMemberHistory") else "subject"
        entries.append({"fullUrl": f"urn:uuid:{e['id']}", "resource": {
            "resourceType": kind, "id": str(e["id"]),
            "meta": {"tag": [{"system": f"{SYSTEM}/provenance", "code": e["verification_status"]}]}, **resource, whose: {"reference": me}}})
    return {"resourceType": "Bundle", "type": "collection", "timestamp": at.isoformat(), "entry": entries}
