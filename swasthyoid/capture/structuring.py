"""Pass 2 of reading a prescription, without a model: the lines the OCR wrote down -> reading items (capture/reading.py).

Deterministic layout reading only (DECISIONS Q5b). Every text in an item is copied from the lines, so nothing here can be
invented; a line that fits nowhere is kept as "other", never dropped. What the words mean is not interpreted: 1+0+1 is put
in the frequency box because of how it is written, and is never converted, completed or checked against a dose.

PROPOSED, REVIEWER-PENDING: the heading words, form words and notations below are the ones the owner approved in
reading.PROMPT, plus their usual spellings. They only decide which box a written text is shown in; the patient checks
every item, and each number of a medicine on its own, before anything is saved.

Input: the validated OCR result (`{"pages": [{"items": [{"text", "confidence", "position"}]}]}`) and each page's size.
Output: a raw reading for reading.validate(), or None when no line has a letter or a digit.
"""
import math
import re
import statistics
import unicodedata

from swasthyoid.capture import letterhead

VERSION = "structuring/4"
MODEL = "layout-rules"
UNSURE = 0.8  # Orus's own advice: check a line below this confidence (its README); not a clinical threshold

UNREAD = "[?]"  # what a transcription puts where it could not read (reading.TRANSCRIBE)

_nfc = lambda text: unicodedata.normalize("NFC", text)  # noqa: E731  (য় has two spellings: patterns and text use one)


def _re(pattern):
    return re.compile(_nfc(pattern), re.IGNORECASE)


_AS_NEEDED = r"(?:as|when|if) (?:needed|required)|প্রয়োজনে|প্রয়োজনমতো|প্রয়োজন মতো|প্রয়োজন হলে"
N = r"(?:[0-9০-৯]{1,2}\s?/\s?[0-9০-৯]|[0-9০-৯]{1,2}|½)"
D = r"[0-9০-৯]"
_MARKER = _re(rf"^\s*(?:\(?{D}{{1,2}}\s*[.)।](?!{D})|[•·*➤\-–—])\s*")
_END = r"(?=[\s.:,;)\d০-৯-]|$)"
_FORM = _re(r"^(?:tab(?:let)?s?|cap(?:sule)?s?|sy[pr]|syrup|susp(?:ension)?|inj(?:ection)?|inh(?:aler)?|drops?|cream|"
            r"oint(?:ment)?|gel|lotion|supp?(?:ository)?|neb(?:uli[sz]er)?|spray|sachet|ট্যাবলেট|ট্যাব|ক্যাপসুল|ক্যাপ|সিরাপ|"
            rf"সাসপেনশন|ইনজেকশন|ইঞ্জেকশন|ইনহেলার|ড্রপ|ক্রিম|মলম|জেল|স্প্রে){_END}")
# "Tab." or "Cap." with a letter lost or misread, before a name: the medicine is kept apart, and marked, as this is a guess
_NEAR_FORM = re.compile(r"^\W?(?:[Tti1I]?[ao][bh]s?|[Tt][aeo][bhd]s?|[CcEeG][aoe]p|[Cc]a[pbg])\s*[.,:;]\s*(?=[A-Z][a-z]{2})")
_LONE_FORM = re.compile(r"^\W?(?:[SCTGE]|[LlF]ab|[SL]ap)\s*[.,:;]\s*(?=[A-Z][a-z]{2})")  # only below Rx: "S. Creatinine" is a test
_RX = _re(r"^(?:rx|r/x|℞|r)\s*[.:;,]?$")

# section -> the headings that open it. A heading stands alone on its line or is followed by a separator.
_HEADINGS = {
    "medication": r"rx|r/x|℞|medicines?|medications?|ঔষধ|ওষুধ",
    "symptom": r"c/c|c/o|chief complaints?|complaints?|symptoms?|প্রধান সমস্যা|সমস্যা|উপসর্গ",
    "examination": r"o/e|on examination|examination|physical examination|শারীরিক পরীক্ষা",
    "investigation": r"[il1]n[vs]|investigations?|ix|tests?|adv(?:ised?)? tests?|lab tests?|পরীক্ষা-নিরীক্ষা|পরীক্ষা নিরীক্ষা|পরীক্ষা",
    "diagnosis": r"dx|d/x|d/d|diagnosis|provisional diagnosis|রোগ নির্ণয়|রোগ",
    "advice": r"(?:(?:general|special|additional|other)\s+)?(?:advices?|advise)(?:\s*(?:&|and|/)\s*instructions?)?|general instructions?|adv|"
              r"সাধারণ (?:উপদেশ|পরামর্শ)|উপদেশ|পরামর্শ",
    "follow_up": r"follow[ -]?up|next visit|পরবর্তী সাক্ষাৎ|পরবর্তী সাক্ষাত",
    "history": r"drug history|d/h|h/o|past history|medical history|history|special notes?|notes?|পূর্বের ওষুধ|পূর্ব ইতিহাস",
}
_HEADING = {section: _re(rf"^({words})\s*(?:[.]?\s*[:：ঃ;]\s*|[.]\s*$|[-–—]\s+|$)(.*)$") for section, words in _HEADINGS.items()}
_BARE_ADVICE = _re(r"^(উপদেশ|পরামর্শ)[\s,.]+(\S.*)$")  # the OCR can lose the colon or read it as a comma
_LABELS = {  # `label: value` pairs, several on one line
    "patient": r"patient(?:'s)? name|name|ame|age|sex|gender|রোগীর নাম|নাম|বয়স|লিঙ্গ",
    "date": r"date|তারিখ",
    "other": r"id no\.?|1d no\.?|id|visit no\.?|reg(?:istration)? no\.?|serial(?: no\.?)?|mobile|phone|address|wt|weight|ht|height|bm[il]|bp|"
             r"pulse|temp|spo2|rr|heart|lung|lungs|others|anaemia|anemia|jaundice|oedema|edema|ঠিকানা|মোবাইল|ওজন",
}
# the OCR can lose the space before a label ("৪৫ বছরতারিখ:") and read its colon as a semicolon
_PAIR = _re(rf"(?:^|(?<=[\s,;.])|(?=তারিখ|বয়স))({'|'.join(_LABELS.values())})\s*[:：ঃ;]\s*")
# ৪ (four) and 8, ৭ (seven) and 9 look alike: one of them among the other script's letters or digits can be either number
_LOOKALIKE = _re(r"(?=.*[a-z0-9])(?=.*[৪৭])|(?=.*[\u0980-\u09ff])(?=.*[89])")
# A dose line that must have been misread somewhere, whatever confidence the OCR gave it. Reading checks, not clinical ones:
# they change nothing and only ask the patient to look closely.
_LENGTH = r"(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)"
_GLUED = _re(rf"\+\s*{D}{{2,3}}\s*{_LENGTH}")  # "1+0+014 days": the end of the schedule and the number of days ran together
_MISREAD = _re(rf"(?<!{D})(?<!{D}\s)(?:(?<!\w)(?:দিন|সপ্তাহ|মাস|বার)(?!ে)|\b(?:days|weeks|months|times|tsp|mg|ml|mcg)\b)|"  # a unit, no number
               rf"দিনে\s*[^\s\d]{{1,2}}\s*বার|{D}\s*m/|"                         # a letter where the number belongs; "100 m/" for ml
               rf"^[0০o]\s*\+\s*[0০o]\s*\+\s*[0০o]$|^(?=.*\+)[\d\s+]*7[\d\s+]*$|"  # a schedule of nothing but zeros; or with a 7, as a handwritten 1 can look
               rf"^(?=.*\+)(?=.*[.,o-])[{D[1:-1]}o+.,\s-]+$|^{D}\s?[.,]\s?{D}\s?[.,]\s?{D}$")  # a schedule whose plus or zero was not read as one
_TWO_SCRIPTS = _re(r"(?=.*[0-9])(?=.*[০-৯])")
# a written-out schedule says that the line is about a medicine, also with no Rx and no "Tab." on the page
_SCHEDULE = _re(rf"{N}\s*\+\s*{N}\s*\+\s*{N}")
_DATE = _re(rf"(?<!{D}){D}{{1,4}}\s?[/.-]\s?(?:{D}{{1,2}}|[a-z]{{3,9}})\s?[/.-]\s?{D}{{2,4}}(?!{D})")
_DOCTOR = _re(r"^(?:dr|prof|professor|assoc(?:iate)?\.? prof|asst\.? prof|ডা|ডাঃ|ডাক্তার|অধ্যাপক|ড)\s*[.:ঃ]?\s+\S|^(?:dr|ডা)[.ঃ]\S")
_FACILITY = letterhead.FACILITY
_DELTA = _re(r"^[Δ∆]\s*[.:]?\s*(\S.*)$")  # the sign for a diagnosis
_ALLERGY = _re(r"allerg|এলার্জি|অ্যালার্জি")
# What a paper says to the patient and not about one medicine, and what is printed on a made-up paper. They only decide where a line is
# shown; a line that is none of these stays with its medicine, and is asked about when there are several (_finish).
_ADVICE = _re(r"^(?:avoid|adequate|plenty of|drink (?:plenty|enough|more)|(?:take )?(?:adequate |proper |enough |complete |bed )?rest\b|(?:no|stop|quit) smoking|"
              r"maintain|balanced diet|eat (?:healthy|balanced|more|less))|বিশ্রাম|ধূমপান|ধুলাবালি|পরিহার কর|এড়িয়ে চল|বেশি (?:করে |বেশি )?পানি|পর্যাপ্ত পানি")
_NOTICE = _re(r"not for (?:treatment|medical use|clinical use|real use)|(?:sample|specimen|dummy) (?:prescription|only)|নমুনা (?:প্রেসক্রিপশন|ব্যবস্থাপত্র)")
_FOLLOW = _re(rf"{D}\s*(?:দিন|সপ্তাহ|মাস)\s*পর(?:ে)?\s*(?:আবার|পুনরায়|দেখা|আস|সাক্ষা)|পরবর্তী সাক্ষা[তৎ]|"
              rf"(?:come back|review|visit|see (?:me|again)|follow[ -]?up)\b.*{D}\s*(?:days?|weeks?|months?)")

# One medicine's attributes, by how they are written. Order matters: an earlier one takes its text first.
_ATTRIBUTES = (
    ("food_instruction", _re(
        rf"(?:খাবারের|খাওয়ার|খাবার|আহারের)\s*(?:{D}+\s*(?:মিনিট|মি|ঘন্টা|ঘণ্টা)\s*[.,ঃ:]?\s*)?(?:আগে|পূর্বে|পরে|পর|সাথে|মাঝে)|(?:ভরা|খালি)\s*পেটে|"
        rf"(?:{D}+\s*(?:min(?:ute)?s?|hours?|hrs?)\s*)?(?:before|after|with)\s*(?:food|meals?|breakfast|lunch|dinner|eating)|empty stomach")),
    ("timing", _re(r"(?:রাতে\s*)?(?:ঘুমানোর|শোবার|শোয়ার)\s*(?:আগে|সময়)|রাতে|সকালে|দুপুরে|বিকালে|বিকেলে|সন্ধ্যায়|"
                   r"at (?:night|bed ?time)|before sleep|in the (?:morning|evening)|bed ?time")),
    ("frequency", _re(
        rf"{N}\s*\+\s*{N}\s*\+\s*{D}(?={D}{{1,2}}\s*{_LENGTH})|{N}\s*\+\s*{N}\s*\+\s*{N}(?:\s*\+\s*{N})?|"
        # the same with a dash, or with a plus or a zero that was read as a dot, a comma or the letter O
        rf"(?<![\w.,/-])[{D[1:-1]}o]\s?(?:[.,]\s?[{D[1:-1]}o]\s?[.,+]|[+-]\s?[{D[1:-1]}o]\s?[+-]|\+\s?[{D[1:-1]}o]\s?[.,])\s?[{D[1:-1]}o](?![\w/])|"
        rf"(?:(?:দিনে|দৈনিক|রোজ|সপ্তাহে|মাসে)\s*)?{D}+\s*বার|"
        rf"(?:প্রতি\s*)?{D}+\s*(?:ঘন্টা|ঘণ্টা)\s*(?:অন্তর|পর\s?পর|পরপর)|{D}+\s*times?(?:\s*(?:a day|daily|per day))?|"
        rf"(?:every\s*)?{D}+\s*(?:hourly|hrly)|every\s*{D}+\s*(?:hours?|hrs?)|(?:once|twice|thrice)(?:\s*(?:a day|daily|weekly))?|"
        rf"\b(?:od|bd|bid|tds|tid|qid|qds|hs|sos|prn|stat)\b|{_AS_NEEDED}")),
    ("duration", _re(
        rf"(?<!{D}){D}{{1,3}}(?:\s*[-–]\s*{D}{{1,3}})?\s*(?:দিন(?!ে)|সপ্তাহ(?!ে)|মাস(?!ে)|বছর|days?|weeks?|wks?|months?|years?)(?!\s*(?:পর|later))|"
        r"চলবে(?!ন)|\bcontinued?\b")),
    ("dose", _re(rf"(?:{D}{{1,2}}\.{D}{{1,2}}|{N})(?:\s?[-–]\s?{N})?\s*(?:চা\s?চামচ|চামচ|ট্যাবলেট|ক্যাপসুল|টি|টা|ফোঁটা|পাফ|মিলি|tsp|tbsp|(?:tea|table)?spoons?|tablets?|tabs?\b|"
                 r"capsules?|caps?\b|drops?|puffs?|ml|units?)(?:\s*করে)?")),
    ("route", _re(r"\b(?:orally|by mouth|per oral|i/?m|i/?v|s/?c|sublingual(?:ly)?|inhale|topical(?:ly)?)\b|মুখে")),
)
_NAME_STOPS = ("food_instruction", "timing", "frequency", "duration")  # these end the name on a one-line medicine; 100 ml does not
_GENERIC = _re(r"^\(?[a-z][a-z0-9 +&,./%-]*\)$|^\([a-z][a-z0-9 +&,./%-]*\)?$")  # "(Esomeprazole)": the name in words, not an instruction
_NOT_A_NAME = _re(r"^(?:take|apply|use|with|after|before|for|do|to|if|then|and)\b")
_EDGE = " \t,;:-–—|()[]×x.।"


def _rows(lines):
    """Lines grouped into printed rows, top to bottom and left to right within a row."""
    if not lines:
        return []
    limit = 0.5 * statistics.median(line["y1"] - line["y0"] for line in lines)
    rows = []
    for line in sorted(lines, key=lambda line: line["y0"] + line["y1"]):
        cy = (line["y0"] + line["y1"]) / 2
        if rows and abs(cy - statistics.fmean((r["y0"] + r["y1"]) / 2 for r in rows[-1])) < limit:
            rows[-1].append(line)
        else:
            rows.append([line])
    return [sorted(row, key=lambda line: line["x0"]) for row in rows]


def _union(boxes):
    boxes = [b for b in boxes if b]
    return [min(b[0] for b in boxes), min(b[1] for b in boxes), max(b[2] for b in boxes), max(b[3] for b in boxes)] if boxes else None


def _lowest(lines):
    """The lowest OCR confidence among the lines; None when the reader gives none (it is never made up)."""
    return min((line["confidence"] for line in lines if line["confidence"] is not None), default=None)


def _merge(row):
    """One written line from its pieces: a dose set far to the right of its medicine is still the same line."""
    return {**row[0], "text": " ".join(line["text"] for line in row), "x1": max(line["x1"] for line in row),
            "confidence": _lowest(row), "box": _union([line["box"] for line in row])}


def _page_lines(page, number, size):
    """The page's lines with a level box (x0..y1, for ordering) and the box on the photo as shares of it (for the page)."""
    out, (width, height) = [], size
    for item in page["items"]:
        text = " ".join(_nfc(item["text"]).split())
        if not text:
            continue
        points = item.get("position") or []
        line = {"text": text, "page": number, "confidence": item.get("confidence"), "box": None}
        if len(points) >= 3:
            xs, ys = [p[0] for p in points], [p[1] for p in points]
            line["box"] = [min(max(v, 0.0), 1.0) for v in (min(xs) / width, min(ys) / height, max(xs) / width, max(ys) / height)]
        out.append((line, points))
    # a tilted photo: turn the corners back by the lines' own angle, so that rows are rows
    angles = [math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) for _, p in out if len(p) == 4]
    tilt = statistics.median_low(angles) if angles else 0.0
    cos, sin = math.cos(-tilt), math.sin(-tilt)
    for n, (line, points) in enumerate(out):
        turned = [(x * cos - y * sin, x * sin + y * cos) for x, y in points] or [(0, n * 10), (1, n * 10 + 8)]  # no boxes: as given
        line.update(x0=min(x for x, _ in turned), x1=max(x for x, _ in turned), y0=min(y for _, y in turned), y1=max(y for _, y in turned))
    return [line for line, _ in out]


def _bare(text):
    return _MARKER.sub("", text, count=1)


def _heading(text):
    """(section, heading as written, the rest of the line), or None."""
    for section, pattern in _HEADING.items():
        if hit := pattern.match(text):
            return section, hit[1], hit[2].strip()
    if hit := _DELTA.match(text):
        return "diagnosis", "Δ", hit[1]
    hit = _BARE_ADVICE.match(text)
    return ("advice", hit[1], hit[2]) if hit else None


def _columns(lines):
    """The page's lines in the order a person reads them: header, the left column (complaints, findings, tests), the right
    column (Rx). Yields (part, line); one column when nothing says otherwise."""
    page_width = max((line["x1"] for line in lines), default=0) - min((line["x0"] for line in lines), default=0)
    left_edge = min((line["x0"] for line in lines), default=0)
    starts = [line for line in lines if _RX.match(line["text"])] or \
        [line for line in lines if _FORM.match(_bare(line["text"])) or _NEAR_FORM.match(_bare(line["text"]))]
    headed = [line for line in lines if _heading(line["text"])] + starts
    if not headed:
        return [("body", _merge(row)) for row in _rows(lines)]
    height = statistics.median(line["y1"] - line["y0"] for line in lines)
    top = min(line["y0"] for line in headed) - 0.3 * height
    header = [line for line in lines if line["y1"] <= top + height * 0.6]
    body = [line for line in lines if line not in header]
    out = [("header", line) for row in _rows(header) for line in row]
    edge = starts[0]["x0"] if starts else left_edge
    left = [line for line in body if edge - left_edge > 0.15 * page_width and line["x1"] < edge + 0.05 * page_width
            and (line["x0"] + line["x1"]) / 2 < edge]
    right = [line for line in body if line not in left]
    return out + [("left", _merge(row)) for row in _rows(left)] + [("body", _merge(row)) for row in _rows(right)]


def _take(text, only=None):
    """({attribute: its text as written}, what is left of the text)."""
    found = {}
    for name, pattern in _ATTRIBUTES:
        if only and name not in only:
            continue
        hits = [m[0].strip() for m in pattern.finditer(text)]
        if hits:
            found[name] = "; ".join(dict.fromkeys(hits))
            text = pattern.sub(" | ", text)
    left = " ".join(part.strip(_EDGE) for part in text.split("|") if part.strip(_EDGE))
    return found, left


def only_rule(text):
    """Whether the words are nothing but how to take something ("As required", "1+0+1"), so no medicine's name."""
    found, left = _take(_nfc(text))
    return bool(found) and not any(c.isalpha() for c in left)


def _split_name(text):
    """A medicine line as (name, the rest): the name ends where its first dose, time or duration begins."""
    cut = min((m.start() for name, pattern in _ATTRIBUTES if name in _NAME_STOPS and (m := pattern.search(text))), default=len(text))
    return text[:cut].rstrip(_EDGE.replace(")", "").replace(".", "")), text[cut:]


def _form(text, section=None):
    """How a medicine line starts: True for a form word, "near" for one with a letter lost, None for neither."""
    if _FORM.match(text):
        return True
    return "near" if _NEAR_FORM.match(text) or (section == "medication" and _LONE_FORM.match(text)) else None


class _Reader:
    def __init__(self):
        self.items, self.section, self.heading, self.medicine = [], None, None, None

    def add(self, category, text, line, label=None):
        text = text.strip(" ,;")
        if not any(c.isalnum() for c in text):
            return None
        item = {"category": category, "label": label, "original_text": text, "lines": [line], "attributes": {}}
        self.items.append(item)
        return item

    def pairs(self, line, text):
        """`label: value` pairs on the line, or False. Anything written before the first pair is kept."""
        hits = list(_PAIR.finditer(text))
        if not hits:
            return False
        if before := text[:hits[0].start()].strip(_EDGE):
            self.add("other", before, line, self.heading)
        for hit, after in zip(hits, [*hits[1:], None]):
            value = text[hit.end():after.start() if after else len(text)].strip(" ,;")
            label = hit[1]
            category = next(c for c, words in _LABELS.items() if re.fullmatch(_nfc(words), label, re.IGNORECASE))
            if category == "date" and not _DATE.search(value):
                category = "other"
            self.add(category, value, line, label)
        return True

    def start_medicine(self, line, text):
        name, rest = _split_name(text)
        self.medicine = self.add("medication", name or text, line, name or text)
        if self.medicine is not None:
            self.medicine["rest"] = [(rest, line)]

    def in_medicines(self, line):
        text, bare = line["text"], _bare(line["text"])
        starts = _form(bare, "medication")
        if not starts and not _take(bare)[0] and _ADVICE.search(bare):
            self.add("advice", bare, line)
            return
        near = starts == "near"
        if not starts:
            left = _take(bare)[1]
            named = re.search(r"[^\W\d_]{3}", left) and not _GENERIC.match(bare) and not _NOT_A_NAME.match(bare)
            done = self.medicine is None or any(_take(t)[0] for t, _ in self.medicine["rest"])
            # a numbered line, or a new Latin name once the medicine before it has its dose
            starts = named and (bare != text or (done and re.match(r"[A-Z]", bare)))
        if starts:
            self.start_medicine(line, bare)
            if near and self.medicine is not None:
                self.medicine["guessed"] = True
        elif self.medicine is None:
            self.add("other", text, line, self.heading)
        elif _GENERIC.match(bare):
            self.medicine["original_text"] += " " + bare
            self.medicine["lines"].append(line)
        else:
            self.medicine["rest"].append((text, line))
            self.medicine["lines"].append(line)

    def read(self, part, line):
        text = line["text"]
        if part == "header":
            if self.pairs(line, text):
                return
            if _DOCTOR.search(text):
                self.add("doctor", text, line)
            elif _FACILITY.search(text):
                self.add("facility", text, line)
            elif date := _DATE.search(text):
                self.add("date", date[0], line)
            else:
                self.add("other", text, line)
            return
        if found := _heading(_bare(text)):
            self.section, self.heading, text = found
            self.medicine = None
            if not text:
                return
            line = {**line, "text": text}
        if _NOTICE.search(text):
            self.add("other", text, line)
        elif _ALLERGY.search(text):
            self.add("allergy", text, line)
        elif letterhead.TEMPLATE.search(text):  # "১৫ দিন/সপ্তাহ/মাস পর": which of the units is meant is not for the code to say
            item = self.add("follow_up" if re.search(rf"{D}\s*(?:দিন|সপ্তাহ|মাস|days?|weeks?|months?)\s*/", text) else "other", text, line)
            if item:
                item["guessed"] = item["category"] == "follow_up"
        elif _FOLLOW.search(text) or (self.section == "follow_up" and not _DOCTOR.search(text)):
            self.add("follow_up", _bare(text), line, self.heading if self.section == "follow_up" else None)
        elif self.section == "medication" or (self.section != "history" and (
                _FORM.match(_bare(text)) or _SCHEDULE.search(text) or (self.section is None and _form(_bare(text))))):
            if self.section != "medication":
                before = self.items[-1] if self.section is None and self.items else None
                self.section, self.heading, self.medicine = "medication", None, None
                if not _form(_bare(text)):  # a schedule: its medicine is named before it, or on the line above
                    name, rest = _split_name(_bare(text))
                    if re.search(r"[^\W\d_]{3}", name):
                        self.start_medicine(line, _bare(text))
                    elif before and before["category"] == "other" and before["label"] is None:
                        before.update(category="medication", label=before["original_text"], rest=[(text, line)], guessed=True)
                        self.medicine = before
                    else:
                        self.add("other", text, line)
                    return
            if self.medicine is not None and _DOCTOR.search(text):
                self.add("doctor", text, line)
            else:
                self.in_medicines(line)
        elif _DOCTOR.search(text):
            self.add("doctor", text, line)
        elif self.section == "investigation":
            for test in re.split(r"\s*[,;]\s*", _bare(text)):
                self.add("investigation", test, line)
        elif self.section == "symptom":
            self.add("symptom", _bare(text), line)
        elif self.section == "diagnosis":
            self.add("diagnosis", text, line)  # whole: "(?)" before a diagnosis means it is not certain
        elif self.section == "advice":
            last = self.items[-1] if self.items else None
            if last and last["category"] == "advice" and _bare(text) == text and not re.search(r"[।.!?]$", last["original_text"]):
                last["original_text"] += " " + text  # the sentence went on to the next line
                last["lines"].append(line)
            else:
                self.add("advice", _bare(text), line)
        elif not self.pairs(line, text):
            self.add("other", _bare(text), line, self.heading)


def _status(text, lines, doubt=False):
    lowest = _lowest(lines)
    return "ambiguous" if doubt or (lowest is not None and lowest < UNSURE) or UNREAD in text or _LOOKALIKE.match(text) else "present"


def _finish(item):
    """The item in the reading's shape (reading.validate checks it again)."""
    medicine = "rest" in item  # its dose lines have their own status; the name has its line's
    guessed = item.pop("guessed", False)  # the line above a schedule was taken as its medicine: the patient is asked
    lines, attributes, extra, doubted, loose = item.pop("lines"), {}, [], set(), 0
    for n, (text, line) in enumerate(item.pop("rest", [])):
        found, left = _take(text)
        loose += bool(n and not found and any(c.isalpha() for c in left))
        for name, value in found.items():
            before = attributes.get(name)
            if before and name == "frequency" and re.search(_nfc(_AS_NEEDED), value, re.IGNORECASE):
                doubted.add(name)  # a second rule for a medicine that has one: it can be another medicine's
            attributes[name] = ("; ".join([before[0], value]), [*before[1], line]) if before else (value, [line])
            if _MISREAD.search(value) or (re.search(D, value) and (_GLUED.search(text) or _TWO_SCRIPTS.match(text))):
                doubted.add(name)
        if re.search(rf"{D}|\+", left) or _MISREAD.search(left):  # a number that fits no box
            doubted.add("special_instruction")
        if any(c.isalnum() for c in left) or (UNREAD in text and not found):  # whatever fits no box is still shown
            extra.append((left if any(c.isalnum() for c in left) else UNREAD, line))
    if loose > 1:  # several lines with no dose in them are more like the paper's general advice: the patient is asked
        doubted.add("special_instruction")
    if extra:
        attributes["special_instruction"] = ("; ".join(t for t, _ in extra), [line for _, line in extra])
    # a medicine with no word on how much or how often: more likely unread than unwritten, so the patient is asked to look
    doubt = guessed or medicine and (not attributes.keys() & {"dose", "frequency"} or _MISREAD.search(item["original_text"]))
    here = [line["box"] for line in lines if line["page"] == lines[0]["page"]]
    return {**item, "normalized": None, "source": {"page": lines[0]["page"], "box": _union(here)},
            "status": _status(item["original_text"], lines[:1] if medicine else lines, doubt),
            "attributes": {name: {"original_text": text, "normalized": None, "status": _status(text, used, name in doubted)}
                           for name, (text, used) in attributes.items()}}


_MARKS = {"ambiguous": {"bn": " [অস্পষ্ট]", "en": " [unclear]"},
          "conflicting": {"bn": " [দুই পড়া মেলেনি]", "en": " [the two readings differ]"}}


def summary(items):
    """Only the written words, put in one sentence per language, each unsure or disputed one marked so. No count: a number not
    on the page is refused by reading.validate."""
    def marked(text, status, lang):
        return (text or "?") + _MARKS.get(status, {}).get(lang, "")

    def words(item, lang):
        if item["category"] != "medication":
            return marked(item["original_text"], item["status"], lang)
        how = [marked(value["original_text"], value["status"], lang) for name in
               ("dose", "frequency", "duration", "route", "timing", "food_instruction", "special_instruction")
               if (value := item["attributes"].get(name)) and value["status"] != "not_mentioned"]
        return marked(item["label"], item["status"], lang) + (f" ({', '.join(how)})" if how else "")

    parts = [("date", "তারিখ", "Date"), ("doctor", "ডাক্তার", "Doctor"), ("diagnosis", "লেখা রোগের নাম", "Written diagnosis"),
             ("medication", "ওষুধ", "Medicines"), ("investigation", "যে পরীক্ষা করতে লেখা", "Tests asked for"),
             ("follow_up", "আবার দেখানো", "Follow-up")]
    out = {"bn": [], "en": []}
    for category, bn, en in parts:
        found = [i for i in items if i["category"] == category][:1 if category in ("date", "doctor") else None]
        for lang, name, stop in (("bn", bn, "।"), ("en", en, ".")):
            if found and category == "medication":  # one medicine on a line
                out[lang].append("\n".join([f"{name}:", *(f"• {words(i, lang)}" for i in found)]))
            elif found:
                out[lang].append(f"{name}: " + "; ".join(words(i, lang) for i in found).rstrip("।. ") + stop)
    return {lang: "\n".join(sentences) or None for lang, sentences in out.items()}


def lines_of(got, sizes):
    """Every line of the OCR result in reading order, as [(part, line)], page by page."""
    return [(part, line) for n, (page, size) in enumerate(zip(got["pages"], sizes), 1)
            for part, line in _columns(_page_lines(page, n, size))]


def transcript(got, sizes):
    """The lines as the reader wrote them down, in reading order: what a page shows as "the text as read"."""
    return [{"page": line["page"], "text": line["text"], "confidence": line["confidence"], "box": line["box"]}
            for _, line in lines_of(got, sizes)]


def _parts(lines):
    """[(part, line)] with the printed parts told apart: "head" (above the patient's line), "foot", and what is in between."""
    def printed(line):
        return letterhead.is_name(line["text"]) or letterhead.kind(line["text"])

    def patient(line):
        return any(re.fullmatch(_nfc(_LABELS["patient"]), hit[1], re.IGNORECASE) for hit in _PAIR.finditer(line["text"]))
    lines = [list(pair) for pair in lines]
    tops = [n for n, (part, line) in enumerate(lines) if part == "header" and line["page"] == 1]
    if not tops:  # no heading on the page: the printed lines it opens with
        tops = list(range(next((n for n, (_, line) in enumerate(lines) if not printed(line)), len(lines))))
    strip = next((i for i, n in enumerate(tops) if patient(lines[n][1])), len(tops))
    for n in tops[:strip]:
        lines[n][0] = "head"
    last = max((i for i, n in enumerate(tops) if i < strip and printed(lines[n][1]) or _PAIR.search(lines[n][1]["text"])
                or _DATE.search(lines[n][1]["text"])), default=-1)
    for n in tops[last + 1:]:  # written between the patient's line and the first medicine: not print
        lines[n][0] = "body"
    body = [n for n, (part, line) in enumerate(lines) if part == "body" and line["page"] == lines[-1][1]["page"]]
    written = [i for i, n in enumerate(body) if (text := _bare(lines[n][1]["text"])) and (
        _form(text, "medication") or _SCHEDULE.search(text) or _RX.match(text) or _heading(text))]
    after = body[written[-1] + 1 if written else 0:]
    foot = next((i for i, n in enumerate(after) if letterhead.is_foot(lines[n][1]["text"])
                 and not (_FOLLOW.search(lines[n][1]["text"]) and re.search(D, lines[n][1]["text"]))), len(after))
    for n in after[foot:]:
        lines[n][0] = "foot"
    return lines


def _printed(category, text, line, details=None, doubt=False):
    """A finished item from the printed part; its details carry only the reader's own doubt."""
    return {"category": category, "label": None if text else category, "original_text": text, "normalized": None,
            "source": {"page": line["page"], "box": line["box"]}, "status": _status(text, [line], doubt) if text else "illegible",
            "attributes": {name: {"original_text": "; ".join(dict.fromkeys(t for t, _ in found)), "normalized": None,
                                  "status": _status("", [used for _, used in found])} for name, found in (details or {}).items()}}


def _unread(item):
    """Whether a loose line is only bits of letters: shown apart for the patient, not in the middle of the text."""
    return item["category"] == "other" and item["label"] is None and (
        item["status"] != "present" or sum(c.isalnum() for c in item["original_text"]) < 4)


def structure(got, sizes):
    """The raw reading of one prescription from its OCR result, or None when nothing was read (the patient then types it).
    A page on which no part of a prescription was recognised is still given, line by line, as "other": what was read is
    never thrown away. sizes: (width, height) of each page image the OCR saw."""
    lines = _parts(lines_of(got, sizes))
    if not lines:
        return None
    doctors, places, rest = letterhead.gather([line for part, line in lines if part == "head"], [line for part, line in lines if part == "foot"])
    loose, reader = {id(line) for line in rest}, _Reader()
    for part, line in lines:
        if part == "foot" and id(line) in loose:
            reader.section, reader.medicine = None, None  # the medicines ended above it
            if any(letterhead.alike(line["text"], d["line"]["text"]) for d in doctors if d["line"]):
                continue  # the same doctor again, as a signature
            reader.read("body", line)
        elif part != "foot" and (part != "head" or id(line) in loose):
            reader.read("header" if part == "head" else part, line)
    if not any(i["category"] == "date" for i in reader.items):  # no labelled date: the only date on the page, if there is one
        dated = [(line, m) for _, line in lines for m in _DATE.finditer(line["text"])]
        if len(dated) == 1:
            reader.add("date", dated[0][1][0], dated[0][0])
    items, seen = [], set()
    for d in doctors:
        first = d["line"] or next(line for found in d["details"].values() for _, line in found)
        name = re.sub(r"^(ডাঃ|ডা|Dr)\s*[,;]", r"\1.", d["line"]["text"]) if d["line"] else ""
        items.append(_printed("doctor", name, first, d["details"], d["guessed"]))
        seen.add(("doctor", name.casefold()))
    items += [_printed("facility", text, line) for text, line in places]
    for item in reader.items:
        key = (item["category"], item["original_text"].casefold())
        if item["category"] in ("doctor", "facility") and key in seen:
            continue  # the same name again as a signature
        seen.add(key)
        items.append(_finish(item))
    if recognised(items):
        for item in filter(_unread, items):
            item["category"] = "unread"
    return {"summary": summary(items), "items": items} if items else None


def typed(lines):
    """A person's own lines, with no page behind them, put into raw items by the same rules."""
    reader = _Reader()
    for line in _page_lines({"items": [{"text": text} for text in lines]}, 1, (1, 1)):
        reader.read("body", line)
    return [_finish(item) for item in reader.items]


def recognised(items):
    """Whether any part of a prescription was found, or only lines."""
    return any(i["category"] not in ("other", "unread") for i in items)
