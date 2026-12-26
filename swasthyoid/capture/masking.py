"""Which lines of a page are covered on the copy that goes to a cloud AI (2.4): a line this server's own OCR found that holds only the
patient's name after its label, their own mobile number or their Health ID. A line with anything else on it stays as it is, because
the reader needs the rest. So this hides some identifiers, never all: a page that goes out is not anonymous, and nothing says it is.
"""
import re
import unicodedata

_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")
_NAME = re.compile(unicodedata.normalize(
    "NFC", r"^\W*(?:patient(?:'?s)?\s*name|name\s+of\s+(?:the\s+)?patient|name|রোগীর\s*নাম|নাম)\s*[:：ঃ;.\-]+\s*[^\d:：]{2,60}$"), re.IGNORECASE)
_LABEL = re.compile(unicodedata.normalize(
    "NFC", r"\b(?:mobile|phone|contact|cell|tel|no|number|patient|health|id)\b|মোবাইল|ফোন|নম্বর|নং|হেলথ|আইডি|রোগীর"), re.IGNORECASE)


def _bare(text):
    return re.sub(r"[\W_]+", "", text).upper()


def covers(lines, phone, health_id):
    """{page number: [box]} with each box as shares of the page, from the reading's lines ({"page", "text", "box"})."""
    out, own = {}, [re.sub(r"\D", "", phone)[-10:], _bare(health_id)]
    for line in lines:
        text = unicodedata.normalize("NFC", line["text"]).translate(_DIGITS)
        rest = _bare(_LABEL.sub(" ", text))
        known = any(value and value in rest and not any(c.isalnum() for c in rest.replace(value, "", 1).removeprefix("88").removeprefix("0"))
                    for value in own)
        if line["box"] and (known or _NAME.match(text)):
            out.setdefault(line["page"], []).append(line["box"])
    return out
