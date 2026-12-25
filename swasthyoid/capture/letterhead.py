"""The printed part of a prescription: whose paper it is (DECISIONS Q5d). Its lines -> one doctor with name, degrees, post,
registration, chamber and contact, and the hospital.

Deterministic, and only about print: which box a line is shown in is decided by the words it holds. Many papers print the
same doctor in Bangla and in English; when the two names sound the same, one language is shown (the one that is not cut off
at the edge of the photo, then the one read with more certainty) and the other stays in the text as read, which is always
kept beside the reading. Nothing is translated, and two doctors whose names differ stay two doctors.
"""
import difflib
import re
import statistics
import unicodedata

SAME = 0.7  # how alike two names must sound to be one name in two scripts; layout only
KINDS = ("qualification", "designation", "registration", "chamber", "contact")
_nfc = lambda text: unicodedata.normalize("NFC", text)  # noqa: E731


def _re(pattern):
    return re.compile(_nfc(pattern), re.IGNORECASE)


# the first letters can be outside the photo ("of. Dr. X"), and a dot can be read as a comma ("ডা, X")
_TITLE = _re(r"^\W*(?:[\w.]{0,10}\s*)?(?:\bdr|ডাঃ|ডা|ডাক্তার)\s*[.,:;ঃ]?\s+(?=\S)|^\W*(?:[\w.]{0,10}\s*)?(?:\bdr|ডা)[.,ঃ](?=\S)|"
             r"^(?:prof|professor|অধ্যাপক)\s*[.:]?\s+(?!of\b|and\b|ও\b)(?=\S)")
_DEGREE = _re(r"\b(?:m?bbs|bcs|fcps|mcps|frcs|facs|facp|fics|mrcp|mrcs|md|ms|mph|m\.?phil|ph\.?d|bds|dds|fcgp|dgo|dch|d-?card|dlo|dmrd|diploma|fellow)\b|"
              r"এম\s?বি\s?বি\s?এস|বিসিএস|এফসিপিএস|এমসিপিএস|এফআরসিএস|এফএসিএস|এফএসিপি|এমআরসিপি|এমডি|এমএস|এমপিএইচ|এমফিল|পিএইচডি|বিডিএস|ডিজিও|ডিসিএইচ|ডিপ্লোমা|ফেলো")
_POST = _re(r"professor|consultant|specialist|surgeon|physician|registrar|medical officer|lecturer|department|\bdept\b|surgery|medicine|"
            r"অধ্যাপক|বিশেষজ্ঞ|কনসালটেন্ট|কনসালট্যান্ট|সার্জন|চিকিৎসক|রেজিস্ট্রার|মেডিকেল অফিসার|প্রভাষক|বিভাগ|সার্জারী|সার্জারি")
_REG = _re(r"^.*?(?:\bb?mdc\b.*?|বিএমডিসি.*?|\breg(?:istration|d)?\b.*?|রেজি.*?)(?:no|নং|নম্বর)?\s*[.:：ঃ;-]*\s*(?=[a-z]?\s?-?\s?[0-9০-৯]{3,})")
_CHAMBER = _re(r"chamber|চেম্বার|visiting|রোগী দেখার সময়|সাক্ষাতের সময়\s*[:ঃ;]")
# a phone word alone is not enough: "মোবাইল কম দেখবেন" is advice
_PHONE = _re(r"(?<![0-9০-৯])(?:\+?(?:88|৮৮))?[0০][1১][0-9০-৯\s-]{8,}|(?:serial|সিরিয়াল|phone|mobile|hotline|মোবাইল|ফোন|হটলাইন)[^:ঃ;]{0,14}[:ঃ;]")
FACILITY = _re(r"hospital|clinic|medical college|diagnostic|health complex|হাসপাতাল(?!ে)|ক্লিনিক(?!ে)|মেডিকেল কলেজ|মেডিক্যাল কলেজ|"
               r"ডায়াগনস্টিক|ডায়াগনোস্টিক|স্বাস্থ্য কমপ্লেক্স")
# a printed line with the unit still to be chosen: "...... দিন/সপ্তাহ/মাস পর দেখা করবেন"
TEMPLATE = _re(r"(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)\s*/\s*(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)")
_KEEP = _re(r"(?:ব্যবস্থাপত্র|প্রেসক্রিপশন|prescription|রিপোর্ট).*(?:সাথে|সঙ্গে|bring|with you)")
_BANGLA, _LATIN = re.compile(r"[\u0980-\u09ff]"), re.compile(r"[a-z]", re.IGNORECASE)

_SOUNDS = dict(zip("কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহংৎ", "kkggncc" "jjnttddnttddnpfbbmjrlssshnt"))
_PAIRS = (("ph", "f"), ("ch", "C"), ("sh", "s"), ("kh", "k"), ("gh", "g"), ("th", "t"), ("dh", "d"), ("bh", "b"), ("jh", "j"),
          ("ck", "k"), ("x", "ks"), ("q", "k"), ("v", "b"), ("z", "j"))


def script(text):
    return "bn" if len(_BANGLA.findall(text)) > len(_LATIN.findall(text)) else "en"


def _sound(text):
    """The consonants a name is spoken with, for a name in either script: "ইবনে কল্পন" and "Ibne Kalpan" are both bnklpn."""
    text = _nfc(text).casefold()
    if script(text) == "bn":
        text = "".join(_SOUNDS.get(c, "") for c in text.replace(_nfc("ড়"), "র").replace(_nfc("ঢ়"), "র"))
    else:
        for pair, sound in _PAIRS:
            text = text.replace(pair, sound)
        text = re.sub(r"g(?=[eiy])", "j", re.sub(r"c(?=[eiy])", "s", text)).replace("c", "k").replace("C", "c")
        text = re.sub(r"[^bcdfghjklmnprst]", "", text)
    return re.sub(r"(.)\1+", r"\1", text)


def alike(a, b):
    """Whether two texts in different scripts are the same name."""
    if script(a) == script(b):
        return False
    a, b = _sound(a), _sound(b)
    return min(len(a), len(b)) >= 3 and difflib.SequenceMatcher(None, a, b).ratio() >= SAME


def bare_name(text):
    return _TITLE.sub("", text, count=1)


def is_name(text):
    return bool(_TITLE.match(text)) and not _DEGREE.match(text)


def kind(text):
    """The box a printed line belongs to, or None. A line about the hospital is "facility"."""
    if _REG.match(text):
        return "registration"
    if _CHAMBER.search(text):
        return "chamber"
    if _DEGREE.search(text):
        return "qualification"
    if FACILITY.search(text):
        return "facility"
    if _POST.search(text):
        return "designation"
    return "contact" if _PHONE.search(text) else None


def is_foot(text):
    return bool(_CHAMBER.search(text) or _PHONE.search(text) or TEMPLATE.search(text) or _KEEP.search(text)
                or (FACILITY.search(text) and not re.search(r"বেন\b|বেন[।.]?$", text)))


def _pieces(line):
    """[(kind, text)]: a post and its hospital on one line are two things."""
    text, found = line["text"], kind(line["text"])
    if found == "facility" and (cut := text.rfind(",", 0, FACILITY.search(text).start())) > 0 and _POST.search(text[:cut]):
        return [("designation", text[:cut]), ("facility", text[cut + 1:])]
    return [(found, text)]


def _cut(line):
    return bool(line["box"]) and (line["box"][0] < 0.012 or line["box"][2] > 0.988)


def _choose(lines):
    """The script to show of a paper printed in two."""
    def worth(lang):
        here = [line for line in lines if script(line["text"]) == lang]
        known = [line["confidence"] for line in here if line["confidence"] is not None]
        return (-sum(map(_cut, here)) / len(here), statistics.fmean(known) if known else 0.0, lang == "bn")
    return max({script(line["text"]) for line in lines}, key=worth)


def find_names(lines):
    """The lines that hold a doctor's name: by the title, by sounding like a name found in the other script, or, when the title
    is lost, the words right above the first degrees. Returns ({line index}, whether it is a guess)."""
    names = {n for n, line in enumerate(lines) if is_name(line["text"])}
    names |= {n for n, line in enumerate(lines) if n not in names and kind(line["text"]) is None
              and any(alike(bare_name(lines[m]["text"]), line["text"]) for m in names)}
    if names:
        return names, False
    for n, line in enumerate(lines):
        if kind(line["text"]) == "qualification":
            above = [m for m in range(n) if script(lines[m]["text"]) == script(line["text"])]
            if above and kind(lines[above[-1]]["text"]) is None and re.fullmatch(r"[^\d:]{5,60}", lines[above[-1]]["text"]):
                return {above[-1]}, True
            break
    return set(), False


def gather(head, foot):
    """(doctors, facilities, the lines that are neither). head: the printed lines above the patient's; foot: those at the end.
    A doctor: {"line": the name's line or None, "guessed", "details": {kind: [(text, line)]}}; a facility: (text, line)."""
    names, guessed = find_names(head)
    doctors, rest = [], []
    for n in sorted(names):
        same = next((d for d in doctors if any(alike(bare_name(head[m]["text"]), bare_name(head[n]["text"])) for m in d["names"])), None)
        if same:
            same["names"].append(n)
        else:
            doctors.append({"names": [n], "details": {}})
    places, foot_places = [], []
    details = [(k, text.strip(" ,;"), line) for n, line in enumerate(head) if n not in names for k, text in _pieces(line)]
    if not doctors and any(k == "qualification" for k, _, _ in details):
        doctors.append({"names": [], "details": {}})  # there is a doctor, but no name could be read
    middle = lambda line: (line["x0"] + line["x1"]) / 2  # noqa: E731
    for k, text, line in details:
        if k == "facility":
            places.append((text, line))
        elif k is None or not doctors:
            rest.append(line)
        else:
            near = min(doctors, key=lambda d: min((abs(middle(head[m]) - middle(line)) for m in d["names"]), default=0))
            near["details"].setdefault(k, []).append((text, line))
    for line in foot:
        k = kind(line["text"])
        if k == "facility" or (k == "chamber" and FACILITY.search(line["text"])):
            foot_places.append(line)
        elif k in ("chamber", "contact") and doctors:
            doctors[0]["details"].setdefault(k, []).append((line["text"], line))
        else:
            rest.append(line)
    for line in foot_places:
        if doctors:
            doctors[0]["details"].setdefault("chamber", []).insert(0, (line["text"], line))
        if not places or not doctors:
            places.append((_CHAMBER.sub("", line["text"], count=1).lstrip(" :;ঃ："), line))
    out = []
    for d in doctors:
        both = len({script(head[n]["text"]) for n in d["names"]}) == 2
        printed = [head[n] for n in d["names"]] + [line for found in d["details"].values() for _, line in found if line in head]
        lang = _choose(printed) if both else None
        one = lambda found: [f for f in found if script(f[1]["text"]) == lang] or found  # noqa: E731
        if both:
            d["details"] = {k: found if k in ("chamber", "contact") else one(found) for k, found in d["details"].items()}
        named = one([(None, head[n]) for n in d["names"]]) if d["names"] else []
        out.append({"line": named[0][1] if named else None, "guessed": guessed, "lang": lang,
                    "details": {k: [(_REG.sub("", t) if k == "registration" else _CHAMBER.sub("", t, count=1).lstrip(" :;ঃ：")
                                     if k == "chamber" and re.match(r"\W*(?:chamber|চেম্বার)", t, re.IGNORECASE) else t, line)
                                    for t, line in d["details"][k]] for k in KINDS if k in d["details"]}})
    kept = []
    for text, line in places:
        twin = next((n for n, (other, _) in enumerate(kept) if alike(text, other)), None)
        if twin is None:
            kept.append((text, line))
        elif _choose([line, kept[twin][1]]) == script(text):
            kept[twin] = (text, line)
    return out, kept, rest
