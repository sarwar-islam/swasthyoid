"""What a lab test is, for a patient who asks (owner decision 2026-12-26): general facts from a public source, never a reading of
a result.

The table names common tests by LOINC code and says which MedlinePlus page belongs to each. MedlinePlus Connect answers a code
with several pages and may change its answer, so a description is shown only from the page named here. Of that page only what the
test is and what it is used for are passed on: never "what do the results mean", a normal range or advice. The patient picks the
test; nothing is matched to a result by itself. Only the code leaves this server.

This material contains content from LOINC (http://loinc.org). LOINC is copyright Regenstrief Institute, Inc. and the Logical
Observation Identifiers Names and Codes (LOINC) Committee and is available at no cost under the license at
http://loinc.org/license.
"""
import html
import re
from datetime import date
from functools import lru_cache

from swasthyoid.medicines import MEDLINEPLUS, Unavailable, _get

LOINC = "2.16.840.1.113883.6.1"
SITE = "https://medlineplus.gov/"
# page: (LOINC code, English name, Bangla name, other names on Bangladeshi reports). Every code was asked on 2026-12-26 and
# answered with its page. Left out: tests whose page is about something else (a blood group's is an antibody screen).
TESTS = {
    "lab-tests/complete-blood-count-cbc": ("58410-2", "Complete blood count (CBC)", "রক্তের সম্পূর্ণ গণনা (CBC)", ("blood cp", "hemogram")),
    "lab-tests/hemoglobin-test": ("718-7", "Hemoglobin", "হিমোগ্লোবিন", ("hb", "hgb", "haemoglobin")),
    "lab-tests/platelet-tests": ("777-3", "Platelet count", "প্লাটিলেট গণনা", ("plt", "thrombocyte")),
    "lab-tests/white-blood-count-wbc": ("6690-2", "White blood count (WBC)", "শ্বেত রক্তকণিকা (WBC)", ("tlc", "total count", "leukocyte")),
    "lab-tests/erythrocyte-sedimentation-rate-esr": ("4537-7", "ESR", "ইএসআর (ESR)", ("erythrocyte sedimentation rate",)),
    "lab-tests/blood-glucose-test": ("2345-7", "Blood glucose", "রক্তের গ্লুকোজ (সুগার)", ("blood sugar", "rbs", "fbs", "fpg", "ogtt", "2habf")),
    "lab-tests/hemoglobin-a1c-hba1c-test": ("4548-4", "HbA1c", "এইচবিএওয়ানসি (HbA1c)", ("a1c", "glycated hemoglobin", "glycosylated haemoglobin")),
    "lab-tests/creatinine-test": ("2160-0", "Creatinine", "ক্রিয়েটিনিন", ("s creatinine", "serum creatinine")),
    "lab-tests/bun-blood-urea-nitrogen": ("3094-0", "Blood urea nitrogen (BUN)", "ব্লাড ইউরিয়া নাইট্রোজেন (BUN)", ("blood urea",)),
    "lab-tests/estimated-glomerular-filtration-rate-egfr-and-gfr-tests": ("33914-3", "eGFR", "ইজিএফআর (eGFR)", ("gfr", "glomerular filtration rate")),
    "lab-tests/uric-acid-test": ("3084-1", "Uric acid", "ইউরিক অ্যাসিড", ("s uric acid",)),
    "lab-tests/electrolyte-panel": ("24326-1", "Electrolytes", "ইলেকট্রোলাইট", ("s electrolytes", "serum electrolytes")),
    "lab-tests/sodium-blood-test": ("2951-2", "Sodium", "সোডিয়াম", ("na",)),
    "lab-tests/potassium-blood-test": ("2823-3", "Potassium", "পটাশিয়াম", ("k",)),
    "lab-tests/calcium-blood-test": ("17861-6", "Calcium", "ক্যালসিয়াম", ("s calcium",)),
    "lab-tests/liver-function-tests": ("24325-3", "Liver function tests (LFT)", "লিভার ফাংশন টেস্ট (LFT)", ()),
    "lab-tests/alt-blood-test": ("1742-6", "ALT (SGPT)", "এএলটি / এসজিপিটি (ALT / SGPT)", ("alanine aminotransferase",)),
    "lab-tests/ast-test": ("1920-8", "AST (SGOT)", "এএসটি / এসজিওটি (AST / SGOT)", ("aspartate aminotransferase",)),
    "lab-tests/alkaline-phosphatase": ("6768-6", "Alkaline phosphatase (ALP)", "অ্যালকালাইন ফসফাটেজ (ALP)", ()),
    "lab-tests/bilirubin-blood-test": ("1975-2", "Bilirubin", "বিলিরুবিন", ("s bilirubin",)),
    "lab-tests/albumin-blood-test": ("1751-7", "Albumin (blood)", "অ্যালবুমিন (রক্ত)", ("s albumin",)),
    "lab-tests/cholesterol-levels": ("24331-1", "Cholesterol / lipid profile", "কোলেস্টেরল / লিপিড প্রোফাইল", ("hdl", "ldl", "fasting lipid profile")),
    "lab-tests/triglycerides-test": ("2571-8", "Triglycerides", "ট্রাইগ্লিসারাইড", ("tg",)),
    "lab-tests/tsh-thyroid-stimulating-hormone-test": ("3016-3", "TSH", "টিএসএইচ (TSH)", ("thyroid stimulating hormone",)),
    "lab-tests/thyroxine-t4-test": ("3024-7", "Thyroxine (T4)", "থাইরক্সিন (T4)", ("ft4", "free t4")),
    "lab-tests/triiodothyronine-t3-tests": ("3051-0", "Triiodothyronine (T3)", "ট্রাইআয়োডোথাইরোনিন (T3)", ("ft3", "free t3")),
    "lab-tests/hepatitis-testing": ("5196-1", "Hepatitis tests", "হেপাটাইটিস পরীক্ষা", ("hbsag", "anti hcv", "anti hbs", "hepatitis b", "hepatitis c")),
    "lab-tests/dengue-fever-test": ("75377-2", "Dengue test", "ডেঙ্গু পরীক্ষা", ("ns1", "dengue igm", "dengue igg")),
    "lab-tests/c-reactive-protein-crp-test": ("1988-5", "C-reactive protein (CRP)", "সি-রিঅ্যাকটিভ প্রোটিন (CRP)", ()),
    "lab-tests/rheumatoid-factor-rf-test": ("11572-5", "Rheumatoid factor (RF)", "রিউমাটয়েড ফ্যাক্টর (RF)", ("ra test",)),
    "lab-tests/ana-antinuclear-antibody-test": ("8061-4", "Antinuclear antibody (ANA)", "অ্যান্টিনিউক্লিয়ার অ্যান্টিবডি (ANA)", ()),
    "lab-tests/troponin-test": ("10839-9", "Troponin", "ট্রপোনিন", ("troponin i", "trop i")),
    "lab-tests/prothrombin-time-test-and-inr-ptinr": ("5902-2", "Prothrombin time (PT / INR)", "প্রোথ্রম্বিন টাইম (PT / INR)", ()),
    "lab-tests/d-dimer-test": ("48065-7", "D-dimer", "ডি-ডাইমার (D-dimer)", ()),
    "lab-tests/ferritin-blood-test": ("2276-4", "Ferritin", "ফেরিটিন", ("s ferritin",)),
    "lab-tests/iron-tests": ("2498-4", "Iron", "আয়রন", ("s iron", "tibc")),
    "lab-tests/vitamin-d-test": ("1989-3", "Vitamin D", "ভিটামিন ডি", ("25 oh vitamin d",)),
    "lab-tests/vitamin-b-test": ("2132-9", "Vitamin B12", "ভিটামিন বি১২", ("b12",)),
    "lab-tests/pregnancy-test": ("2106-3", "Pregnancy test", "গর্ভাবস্থার পরীক্ষা", ("hcg", "beta hcg")),
    "lab-tests/prostate-specific-antigen-psa-test": ("2857-1", "PSA", "পিএসএ (PSA)", ("prostate specific antigen",)),
    "lab-tests/amylase-test": ("1798-8", "Amylase", "অ্যামাইলেজ", ("s amylase",)),
    "lab-tests/lipase-tests": ("3040-3", "Lipase", "লাইপেজ", ("s lipase",)),
    "lab-tests/bacteria-culture-test": ("630-4", "Culture test", "কালচার পরীক্ষা", ("urine culture", "blood culture", "culture sensitivity", "c s")),
    "lab-tests/microalbumin-creatinine-ratio": ("14959-1", "Urine albumin / creatinine ratio", "প্রস্রাবে অ্যালবুমিন / ক্রিয়েটিনিন অনুপাত", ("acr", "microalbumin")),
    "urinalysis.html": ("24356-8", "Urine test (urinalysis)", "প্রস্রাব পরীক্ষা (Urine R/E)", ("urine r e", "urine r m e", "urine routine")),
}


def listing():
    return [{"id": page, "name": name, "name_bn": bangla, "also": list(also)} for page, (_, name, bangla, also) in TESTS.items()]


def _lines(text):
    """The paragraphs and list items of a piece of the source's HTML, as plain text."""
    found = re.findall(r"<(p|li)\b[^>]*>(.*?)(?=</p>|</li>|<ul|<ol|<li\b|<p\b)", text, re.S)
    return [("• " if tag == "li" else "") + line for tag, inner in found
            if (line := " ".join(html.unescape(re.sub(r"<[^>]*>", "", inner)).split()))]


@lru_cache(maxsize=len(TESTS))
def _about(page, day):
    feed = _get(MEDLINEPLUS, **{"mainSearchCriteria.v.cs": LOINC, "mainSearchCriteria.v.c": TESTS[page][0],
                                "knowledgeResponseType": "application/json"}).get("feed", {})
    entry = next((e for e in feed.get("entry") or [] if e["link"][0]["href"].split("?")[0].rstrip("/") == SITE + page), None)
    if entry is None:
        return {"title": None, "parts": [], "url": None}
    intro, *rest = re.split(r"<h2[^>]*>(.*?)</h2>", entry["summary"]["_value"], flags=re.S)
    sections = list(zip(rest[::2], rest[1::2]))
    if sections:  # a test's page: only these two headings; a short topic page has none and is passed on whole
        sections = [(h, text) for h, text in sections if re.match(r"What (is|are) (?!it used)", h.strip())][:1] + [
            (h, text) for h, text in sections if re.match(r"What (is it|are they) used for", h.strip())]
    else:
        sections = [("", intro)]
    parts = [{"heading": " ".join(html.unescape(re.sub(r"<[^>]*>", "", h)).split()), "lines": _lines(text)} for h, text in sections]
    parts = [p for p in parts if p["lines"]]
    return {"title": entry["title"]["_value"] if parts else None, "parts": parts, "url": SITE + page if parts else None}


def about(page):
    """What MedlinePlus says this test is and is used for; nulls when its page did not come back. KeyError: not in the table."""
    TESTS[page]
    try:
        return _about(page, date.today())
    except (KeyError, IndexError, TypeError, AttributeError):  # an answer in a shape we do not know
        raise Unavailable from None
