"""The one text a patient reads, edits and saves (DECISIONS Q5c): a document's reading written out under headings, and that
text read back into items.

Deterministic both ways. write() copies the words of the items and marks every unsure one; only what was found is written, so
there is no empty box. read() keeps an untouched part exactly as it was read (id, place on the photo, status) and takes an
edited part by the same layout rules as a reading (capture/structuring.py). Nothing is completed or interpreted. A part that
goes into the record and still carries a mark, has no medicine name or says one thing twice is reported, and is never saved.
"""
import difflib
import re
import unicodedata

from psycopg.rows import dict_row

from swasthyoid.capture import extraction, extraction_crypto, parsers, reading, structuring
from swasthyoid.capture.reading_categories import CATEGORIES

LANGS = ("bn", "en")
MAX_LENGTH = 40_000

_nfc = lambda text: unicodedata.normalize("NFC", text)  # noqa: E731
_clean = lambda text: " ".join(_nfc(text).split())  # noqa: E731

# section -> its heading in Bangla and English. The dose stays under its own medicine: in a list of its own, deleting one
# medicine would give its dose to the next.
_HEADINGS = {
    "patient": ("রোগীর তথ্য", "Patient Information"),
    "paper": ("প্রেসক্রিপশনের তথ্য", "Prescription Information"),
    "doctor": ("ডাক্তারের তথ্য", "Doctor Information"),
    "diagnosis": ("রোগনির্ণয়", "Diagnosis"),
    "medication": ("ওষুধ, মাত্রা ও খাওয়ার নিয়ম", "Prescribed Medicines, Dosage and Instructions"),
    "notes": ("অন্যান্য তথ্য", "Additional Notes"),
}
_PAPER = ("নথির তথ্য", "Document Information")  # the same section on a paper that is not a prescription
_SECTION = {"date": "paper", "admission": "paper", "facility": "paper", "patient": "patient", "doctor": "doctor",
            "diagnosis": "diagnosis", "medication": "medication"}  # every other category: notes
# category -> the word before its text: Bangla, English, then other words a person may type for it
_KINDS = {
    "date": ("তারিখ", "Date"), "admission": ("ভর্তির তারিখ", "Admission date"),
    "facility": ("হাসপাতাল বা ক্লিনিক", "Hospital or clinic", "হাসপাতাল", "ক্লিনিক", "Hospital", "Clinic"),
    "symptom": ("উপসর্গ", "Symptoms", "Symptom"), "investigation": ("পরীক্ষা", "Test", "Tests"),
    "allergy": ("অ্যালার্জি", "Allergy", "এলার্জি", "Allergies"), "advice": ("পরামর্শ", "Advice", "উপদেশ"),
    "follow_up": ("আবার দেখানো", "Follow-up", "Follow up"),
}
_NAMES = {
    "strength": ("শক্তি", "Strength"), "form": ("ধরন", "Form"), "dose": ("ডোজ", "Dose"),
    "quantity": ("মোট পরিমাণ (ডোজ নয়)", "Total quantity (not the dose)"), "frequency": ("দিনে কতবার", "How often"),
    "duration": ("কতদিন", "How long"), "route": ("কীভাবে নেবেন", "How to take it"), "timing": ("কখন", "When"),
    "food_instruction": ("খাবারের সাথে", "With food"), "special_instruction": ("বিশেষ নির্দেশ", "Special instruction"),
    "qualification": ("যোগ্যতা", "Qualifications"), "designation": ("পদ ও বিভাগ", "Post and department"),
    "registration": ("BMDC রেজি. নং", "BMDC Reg. No."), "chamber": ("চেম্বার", "Chamber"), "contact": ("যোগাযোগ", "Contact"),
    "result": ("ফলাফল", "Result"), "unit": ("একক", "Unit"), "reference_range": ("স্বাভাবিক সীমা", "Reference range"),
}
UNCLEAR = {"bn": "[অস্পষ্ট]", "en": "[Unclear]"}
_DIFFERS = {"bn": "মেলেনি", "en": "Differs"}
_NOTHING = {"bn": "কিছু লেখা নেই", "en": "nothing written"}

_SECTIONS = {_nfc(word).casefold(): section for section, words in (*_HEADINGS.items(), ("paper", _PAPER)) for word in words}
_KIND = {_nfc(word).casefold(): category for category, words in _KINDS.items() for word in words}
_ATTRIBUTE = {_nfc(word).casefold(): name for name, words in _NAMES.items() for word in words}
_LABELLED = re.compile(r"^(?:[-–—•*]\s*)?([^:：]{1,40}?)\s*[:：]\s*(.*)$")
_BULLET = re.compile(r"^[-–—•*]\s+")
_NUMBER = re.compile(r"^\(?[0-9০-৯]{1,2}\s*[.)।](?![0-9০-৯])\s*")
# a bracket lost in editing must not turn a mark into a medicine's name
_UNCLEAR = re.compile(_nfc(r"\[\s*(?:অস্পষ্ট|unclear|\?)\s*\]?|(?:অস্পষ্ট|unclear)\s*\]"), re.IGNORECASE)
_DIFFER = re.compile(_nfc(r"\[?\s*(?:মেলেনি|differs)\s*[:：][^\]]*\]?"), re.IGNORECASE)
_REGISTRATION = re.compile(r"reg|bmdc|রেজি|নিবন্ধন", re.IGNORECASE)
_DIGITS = str.maketrans("0123456789", "০১২৩৪৫৬৭৮৯")
_PLAIN = str.maketrans("|[]", "/()")
UNSURE = ("ambiguous", "conflicting", "illegible")


# ---- items -> text

def _marked(text, value, lang, attribute=False):
    """The words as read, with a mark when they are unsure: two different readings are shown side by side, neither first."""
    text = _clean(text or "").replace(structuring.UNREAD, UNCLEAR[lang])
    if value.get("second") or (attribute and "second" in value):
        sides = (text or _NOTHING[lang], _clean(value["second"] or "") or _NOTHING[lang])
        return f"[{_DIFFERS[lang]}: {' | '.join(side.translate(_PLAIN) for side in sides)}]"
    if value["status"] in UNSURE and UNCLEAR[lang] not in text:
        text = f"{text} {UNCLEAR[lang]}".strip()
    return text


def _with_name(item):
    """A medicine whose name is all that is written before its first dose: a model's short name can leave the strength out."""
    if item["category"] != "medication" or not item["original_text"]:
        return item
    whole = structuring._split_name(item["original_text"])[0]
    short = item["label"]
    return {**item, "label": whole} if whole and (not short or _clean(short).casefold() in _clean(whole).casefold()) else item


def _nameless(item):
    """How to take something ("As required") that a reader took for a medicine: it becomes the rule of a medicine nobody named, so
    the patient is asked whose it is. The code does not guess, and the stored reading stays as it was."""
    words = item["label"] or item["original_text"]
    if item["category"] != "medication" or not words or not structuring.only_rule(words):
        return item
    made = _medicine([_clean(words)])
    out = {**item, **{k: made[k] for k in ("label", "original_text", "status")}, "attributes": dict(item["attributes"])}
    for name, value in made["attributes"].items():
        before = out["attributes"].get(name)
        if not before or not before["original_text"]:
            out["attributes"][name] = value
        elif value["original_text"] not in before["original_text"]:
            _add(out, name, value["original_text"], value["status"])
    return out


def _head(item, lang):
    category, label, text = item["category"], _clean(item["label"] or ""), item["original_text"]
    if category == "medication":
        return _marked(label or text, item, lang)
    body = _marked(text, item, lang)
    if category == "doctor":
        named = _REGISTRATION.search(label)
    elif category == "diagnosis" or (category in _KINDS and category != "investigation"):
        named = False
    else:
        named = label and label.casefold() not in (category, "other", *map(str.casefold, _KINDS.get(category, ())))
    if named and label.casefold() not in _clean(text).casefold():
        body = f"{label}: {body}"
    return f"{_KINDS[category][LANGS.index(lang)]}: {body}" if category in _KINDS else body


def _blocks(items, lang):
    """[(section, item, its lines)] in the order of the headings; a medicine's number is not in its lines."""
    order, out = ["doctor", *_KINDS], []
    where = _SECTION | ({"facility": "doctor"} if any(i["category"] == "doctor" for i in items) else {})
    for section in _HEADINGS:
        here = [i for i in items if where.get(i["category"], "notes") == section and i["category"] != "unread"]  # unread: shown apart
        for item in sorted(here, key=lambda i: order.index(i["category"]) if i["category"] in order else len(order)):
            lines = [_head(item, lang)]
            for name, value in item["attributes"].items():
                if value["original_text"] or value["status"] in UNSURE:
                    label = _NAMES[name][LANGS.index(lang)] if name in _NAMES else name.replace("_", " ")
                    lines.append(f"- {label}: {_marked(value['original_text'], value, lang, attribute=True)}")
            out.append((section, item, lines))
    return out


def write(items, doc_type):
    """The items as one text in each language: {"bn", "en"}. A heading with nothing under it is not written."""
    out = {}
    for lang in LANGS:
        parts, last, n = [], None, 0
        for section, _, lines in _blocks(items, lang):
            if section != last:
                words = _PAPER if section == "paper" and doc_type != "prescription" else _HEADINGS[section]
                parts += ["", words[LANGS.index(lang)]]
            if section == "medication":
                n += 1
                number = str(n).translate(_DIGITS) if lang == "bn" else str(n)
                lines = ([""] if n > 1 else []) + [f"{number}. {lines[0]}", *lines[1:]]
            parts += lines
            last = section
        out[lang] = "\n".join(parts).strip()
    return out


# ---- text -> items

def _heading(line):
    return _SECTIONS.get(line.strip(" #*=:：").casefold())


def _labelled(line, words):
    """(what the label stands for, the text after it) when the line starts with one of the words, or None."""
    hit = _LABELLED.match(line)
    return (words[hit[1].casefold()], hit[2]) if hit and hit[1].casefold() in words else None


def _plain(text):
    """(the text without a mark, its status): a mark left in the text means nobody has settled it yet."""
    if _DIFFER.search(text):
        return text, "conflicting"
    without = _clean(_UNCLEAR.sub(" ", text))
    return (text, "present") if without == text else (without, "ambiguous" if without else "illegible")


def _item(category, text, status, label=None):
    return {"category": category, "label": label or (None if text else category), "original_text": text, "normalized": None,
            "status": status, "source": {"page": 1, "box": None}, "attributes": {}}


def _add(item, name, text, status):
    """One attribute more. The same one twice is not settled by the code: it can be another medicine's line."""
    if not text and status == "present":
        return  # "- ডোজ:" with nothing after it
    before = item["attributes"].get(name)
    if before:
        text = "; ".join(filter(None, (before["original_text"], text)))
        status = status if name == "special_instruction" and before["status"] == "present" else "conflicting"
    item["attributes"][name] = {"original_text": text or None, "normalized": None, "status": status}


def _attributes(item, lines):
    for line in lines:
        if found := _labelled(line, _ATTRIBUTE):
            _add(item, found[0], *_plain(found[1]))
            continue
        text, status = _plain(_BULLET.sub("", line))
        if status == "conflicting":
            _add(item, "special_instruction", text, status)
            continue
        taken, left = structuring._take(text)
        for name, value in taken.items():
            _add(item, name, value, status)
        if left or not taken:
            _add(item, "special_instruction", left, status)
    return item


def _medicine(lines):
    head = _NUMBER.sub("", lines[0], count=1)
    if _labelled(head, _ATTRIBUTE):  # a dose with no medicine above it: whose it is, is not guessed
        return _attributes(_item("medication", "", "illegible"), [head, *lines[1:]])
    text, status = _plain(head)
    name, inline = (text, "") if status == "conflicting" else structuring._split_name(text)
    if not any(c.isalpha() for c in name):
        name, inline, status = "", text, "illegible"
    return _attributes(_item("medication", name, status, name), [*([inline] if inline.strip(structuring._EDGE) else []), *lines[1:]])


def _other(section, lines):
    """One line of any other section; None when only an empty label is left of it."""
    line = _BULLET.sub("", lines[0])
    found = _labelled(line, _KIND)
    text, status = _plain(found[1] if found else line)
    if not text and status == "present":
        return None
    label = None
    if found:
        category = found[0]
    elif section == "paper":
        category = "date" if structuring._DATE.fullmatch(text) else "facility" if structuring._FACILITY.search(text) else "other"
    elif section == "notes":
        category = "allergy" if structuring._ALLERGY.search(text) else "other"
    else:
        category = section
    if category in ("patient", "other", "doctor") and (hit := re.match(r"^([^\d:：]{1,40})[:：]\s*(.+)$", text)) \
            and (category != "doctor" or _REGISTRATION.search(hit[1])):
        label, text = hit[1].strip(), hit[2]
    return _attributes(_item(category, text, status, label), lines[1:])


def _typed(lines):
    """Text with none of our headings: a person's own lines, by the same rules as a reading's."""
    items = structuring.typed([_UNCLEAR.sub(structuring.UNREAD, line) for line in lines if line])
    for value in (v for item in items for v in (item, *item["attributes"].values())):
        value["status"] = _plain(value["original_text"] or "")[1]  # what a person typed is not a misreading
    dates = [i for i in items if i["category"] == "other" and structuring._DATE.fullmatch(i["original_text"])]
    if len(dates) == 1 and not any(i["category"] == "date" for i in items):
        dates[0]["category"] = "date"
    return items


def _needed(doc_type):
    """The categories that become part of the record: these must be clear before they are saved."""
    if doc_type not in extraction.SCHEMAS or not extraction.SCHEMAS[doc_type]:
        return set()
    return {c for c, known in CATEGORIES.items() if known["legacy"]} | ({"investigation"} if doc_type == "lab_report" else set())


def _unsettled(item):
    if item["category"] == "doctor":  # only the name goes into the record, not the degrees or the chamber
        return item["status"] in UNSURE
    if item["category"] == "medication" and structuring.only_rule(item["label"] or item["original_text"] or ""):
        return True  # a check saved before this rule was known
    return item["status"] in UNSURE or any(a["status"] in UNSURE for name, a in item["attributes"].items() if name != "quantity")


def read(text, items, doc_type):
    """(items, the lines that must be settled first) from an edited text and the items it was written from."""
    raw = text.split("\n")
    lines = [_clean(line) for line in raw]
    if not any(_heading(line) for line in lines):
        typed = _typed(lines)
        unsure = [i for i in typed if i["category"] in _needed(doc_type) and _unsettled(i)]
        return typed, [r for r, line in zip(raw, lines) if _plain(line)[1] != "present"] if unsure else []
    blocks, section, going_on = [], "notes", False
    for n, line in enumerate(lines):
        if not line:
            going_on = False  # an empty line ends a medicine, so the next dose is never added to it
        elif found := _heading(line):
            section, going_on = found, False
        else:
            starts = not _labelled(line, _ATTRIBUTE) and (section != "medication" or _NUMBER.match(line) or structuring._FORM.match(line))
            if starts or not going_on:
                blocks.append((section, []))
            blocks[-1][1].append(n)
            going_on = True
    known, texts = {}, []
    for lang in LANGS:
        for part, item, written in _blocks(items, lang):
            known.setdefault((part, tuple(map(_clean, written))), []).append(item)
            texts.append((part, "\n".join(written), item))
    out, used, edited = [], set(), []
    for part, numbers in blocks:
        here = [lines[n] for n in numbers]
        key = (part, (_NUMBER.sub("", here[0], count=1), *here[1:]) if part == "medication" else tuple(here))
        same = next((i for i in known.get(key, []) if i["id"] not in used), None)
        if same is not None:
            used.add(same["id"])
            out.append((same, numbers))
        elif (item := _medicine(here) if part == "medication" else _other(part, here)) is not None:
            edited.append((len(out), part, "\n".join(key[1]), item))
            out.append((item, numbers))
    for place, part, words, item in edited:  # an edited part keeps the id and the place of what it was edited from
        near = [(difflib.SequenceMatcher(None, words, was).ratio(), n) for n, (p, was, i) in enumerate(texts)
                if p == part and i["id"] not in used]
        score, n = max(near, default=(0, 0))
        if score >= 0.6:
            source = texts[n][2]
            used.add(source["id"])
            item.update(id=source["id"], source=source["source"])
            if item["category"] == "other" and source["category"] not in CATEGORIES:
                item["category"] = source["category"]
        else:
            item["id"] = f"t{place + 1}"
    needed, unsettled = _needed(doc_type), []
    for item, numbers in out:
        if item["category"] in needed and _unsettled(item):
            marked = [n for n in numbers if _plain(lines[n])[1] != "present"]
            unsettled += [raw[n] for n in marked or numbers]
    return [item for item, _ in out], unsettled


# ---- what the text is written from

_FIELD_LABELS = {"printed_patient_name": "Name", "prescriber_registration": "Reg. No."}


def _cell(cell):
    """(text, unsure) of a field: an extracted one as the OCR wrote it, or a checked one (a plain value)."""
    if not isinstance(cell, dict):
        return cell or "", False
    text = cell.get("raw") or cell.get("value") or ""
    return text, bool(text) and (cell.get("value") is None or cell.get("confidence", 0) < extraction.CONFIDENCE_THRESHOLD)


def from_fields(fields, raw_text=""):
    """Items from the fixed fields of a document that has no reading, and every line of its text that is in none of them."""
    items, words = [], set()

    def item(category, text, unsure, label=None):
        words.update(text.split())
        return _item(category, _clean(text), "ambiguous" if unsure else "present", label)

    for name, value in (fields or {}).items():
        if name in parsers.CATEGORY and (cell := _cell(value))[0]:
            items.append(item(parsers.CATEGORY[name], *cell, _FIELD_LABELS.get(name)))
        for row in value if name in ("medications", "tests") and isinstance(value, list) else []:
            first = "name_as_written" if name == "medications" else "test_name"
            text, unsure = _cell(row.get(first))
            if name == "medications":
                words.update(text.split())
                made = _medicine([_clean(text)])
                for part in (made, *made["attributes"].values()):
                    part["status"] = "ambiguous" if unsure and part["status"] == "present" else part["status"]
            else:
                made = item("investigation", text, unsure)
            for sub, cell in row.items():
                text, unsure = _cell(cell) if sub != first else ("", False)
                words.update(text.split())
                if sub == "dose_instruction" and text:
                    _attributes(made, [_clean(text)])
                elif text:
                    _add(made, sub, _clean(text), "ambiguous" if unsure else "present")
            items.append(made)
    seen = {_clean(word) for word in words}
    for line in map(_clean, raw_text.splitlines()):
        if any(c.isalnum() for c in line) and not set(line.split()) <= seen:
            items.append(_item("other", line, "present"))
    return [{**i, "id": f"i{n}"} for n, i in enumerate(items[:reading.MAX_ITEMS], 1)]


def read_items(conn, document_id):
    """What was read from the paper, unverified: the reading's items, or the fixed fields' when it has none."""
    got = reading.latest(conn, document_id)
    if got is not None:
        return [_nameless(_with_name(i)) for i in got["reading"]["items"]]
    last = extraction.latest(conn, document_id)
    return [_nameless(i) for i in from_fields(last["fields"], last["raw_text"])] if last else []


def last_check(conn, document_id):
    """The newest saved check, unless the paper was read again after it: then it is a check of something else."""
    return conn.cursor(row_factory=dict_row).execute(
        "SELECT * FROM document_reviews r WHERE document_id = %s AND NOT EXISTS (SELECT 1 FROM extractions e "
        "WHERE e.document_id = r.document_id AND e.created_at > r.created_at) ORDER BY version DESC LIMIT 1", [document_id]).fetchone()


def shown_items(conn, document_id):
    """(the items the text is written from, whether they are the patient's own check)."""
    check = last_check(conn, document_id)
    if check is None:
        return read_items(conn, document_id), False
    if check["reading"] is None:
        return from_fields(extraction_crypto.open_fields(check["fields"])), True
    return [_with_name(i) for i in extraction_crypto.open_fields(check["reading"])["items"]], True

