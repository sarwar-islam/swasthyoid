"""Two independent readings of the same prescription compared, medicine by medicine (DECISIONS Q5b).

Deterministic. It never picks a winner and never fills a gap: where the readers differ, the value is marked "conflicting" and
the other reader's text is put beside it (`second`; None: the other reader found nothing there) for the patient to match with
the paper. Two readers agreeing proves
nothing either, so agreement adds no mark and removes none: every medicine is still checked against the photo (M3).
"""
import difflib
import re
import unicodedata

from swasthyoid.capture.reading_categories import MEDICATION_ATTRIBUTES

ALIKE = 0.6  # how alike two names must be to be the same line on the paper; layout matching only, not a drug match
_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def _key(text):
    """The text for comparing: letters and numbers only, a number by its value (০৭ is 7), case, spacing and signs ignored
    (1-0-1 is 1+0+1), except the stroke of a fraction: 1/2 is not 1-2."""
    text = unicodedata.normalize("NFC", text or "").translate(_DIGITS).casefold()
    return tuple(str(int(t)) if t.isdigit() else t.strip() for t in re.findall(r"\d+|(?<=\d)\s*/\s*(?=\d)|[^\W\d_\u0980-\u09ff]+|[\u0980-\u09ff]+", text))


def flag_unsupported(items, lines):
    """Marks each part of an AI's own list of items that holds a word or a number which is not in the text copied from the same
    photo: one of the two is wrong, and only the paper says which (DECISIONS Q5c). Returns how many it marked."""
    copied, marked = {part for line in lines for part in _key(line["text"])}, 0
    for item in items:
        for value in (item, *item["attributes"].values()):
            if value["status"] == "present" and set(_key(value["original_text"])) - copied:
                value["status"] = "ambiguous"
                marked += 1
    return marked


def _name(item):
    return item["label"] or item["original_text"]


def _pairs(ours, theirs):
    """[(our medicine, theirs or None)] and the ones only they have: most alike first, each used once."""
    scored = sorted(((difflib.SequenceMatcher(None, "".join(_key(_name(a))), "".join(_key(_name(b)))).ratio(), -i, -j)
                     for i, a in enumerate(ours) for j, b in enumerate(theirs)), reverse=True)
    match, used = {}, set()
    for score, i, j in scored:
        if score >= ALIKE and -i not in match and -j not in used:
            match[-i] = -j
            used.add(-j)
    return [(a, theirs[match[i]] if i in match else None) for i, a in enumerate(ours)], \
        [b for j, b in enumerate(theirs) if j not in used]


def compare(ours, theirs):
    """Marks our checked reading in place with what the other checked reading says. Returns how many differences it marked."""
    medicines = [i for i in ours["items"] if i["category"] == "medication"]
    pairs, extra = _pairs(medicines, [i for i in theirs["items"] if i["category"] == "medication"])
    marked = 0
    for mine, other in pairs:
        if other is None:  # only one reader saw this medicine
            mine["status"], mine["second"] = "ambiguous" if mine["status"] == "present" else mine["status"], None
            marked += 1
            continue
        if _key(_name(mine)) != _key(_name(other)):
            mine["status"], mine["second"] = "conflicting", _name(other)
            marked += 1
        for name in MEDICATION_ATTRIBUTES:
            value, theirs_too = mine["attributes"][name], other["attributes"][name]["original_text"]
            if _key(value["original_text"]) != _key(theirs_too):
                value["status"], value["second"] = "conflicting", theirs_too
                marked += 1
    for n, item in enumerate(extra, 1):
        ours["items"].append({**item, "id": f"s{n}", "status": "conflicting", "second": None})
        marked += 1
    return marked
