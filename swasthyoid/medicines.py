"""What a medicine is, for a patient who asks (owner decision 2026-12-23): general facts from public sources, never advice.

- Bangladesh's registered products (brand, ingredient, strength, form, company) come from the DGDA drug registry on the
  DGHS terminology server.
- What an ingredient is used for comes from MedlinePlus Connect (US National Library of Medicine), found through RxNorm.

Only the medicine's name leaves this server: no patient, account or address. Nothing is stored; answers stay in this
process's memory for the day. A wrong description is worse than none, so one is shown only when the ingredient resolves to
exactly one RxNorm ingredient AND MedlinePlus has a page with that very name for the way the product is used. (Asking
MedlinePlus for a salt such as "Metformin Hydrochloride" answers with other medicines first.) No dose, price or interaction
is given, and nothing here feeds the timeline, reminders or safety checks.

Added 2026-12-26 (owner decision), facts of the same kind: registered products with the very same content, whether an ingredient
is an antibiotic, and which of the patient's written names contain the same ingredient. The last compares names only: whether two
medicines together are right is for a doctor, and "not found" never means "safe".
"""
import difflib
import html
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from functools import lru_cache

import httpx

REGISTRY = "https://tr.ocl.dghs.gov.bd/api/orgs/MoHFW/sources/DGDA-Drugs/concepts/"
RXNORM = "https://rxnav.nlm.nih.gov/REST/"
MEDLINEPLUS = "https://connect.medlineplus.gov/service"
RXCUI = "2.16.840.1.113883.6.88"
TIMEOUT = 20.0  # seconds a request; the web waits 30 for the whole answer
MAX_ITEMS = 30
MAX_BRANDS, PAGE = 100, 1000  # products shown with the same content; what the registry returns at once
MAX_NAMES = 16  # names compared at once: 24 took 32 seconds from the real registry, and the web waits 30
ANTIBIOTICS = "J01"  # WHO's ATC group "antibacterials for systemic use"
# PROPOSED, REVIEWER-PENDING: how alike a registered name must be to be offered for a misread one, and how many are offered.
# Neither says that a name is right: Renom is nearer to Renorma (a hormone) than to Renova (paracetamol).
ALIKE, MAX_SIMILAR = 0.7, 6
FORM_OF = {"ab": "tablet", "tab": "tablet", "tabs": "tablet", "cap": "capsule", "caps": "capsule", "syp": "syrup", "syr": "syrup", "inj": "injection", "susp": "suspension"}
MAX_INGREDIENTS = 8  # multivitamins list more; the first ones are looked up
NOT_FOR_PATIENTS = {"raw materials", "pellets", "bolus"}  # factory material, and the registry's animal-only form
# how a prescription starts a line ("Tab. ..."): never part of a name to look for
FORM_WORDS = {"tab", "tabs", "tablet", "cap", "caps", "capsule", "syp", "syr", "syrup", "inj", "injection", "susp", "suspension"}
# How the registry words a form -> the ending of MedlinePlus's page for that use. First match wins, so "Eye Ointment" is for
# the eye and "Inhalation Capsule" is not swallowed. The unsuffixed page is about the medicine taken by mouth.
USES = ((r"inject|infusion", " injection"), (r"\beye\b|ophthalm", " ophthalmic"), (r"\bear\b", " otic"), (r"nasal", " nasal"),
        (r"inhal|nebuli", " oral inhalation"), (r"vagin", " vaginal"), (r"supposit|rectal", " rectal"),
        (r"cream|ointment|lotion|shampoo|\bgel\b", " topical"),
        (r"tablet|capsule|syrup|suspension|paediatric drops|sachet|oral (solution|powder|drops)", ""))


class Unavailable(Exception):
    """A source did not answer usefully. Carries nothing: the caller must not log what was asked."""


def _get(url, **params):
    try:
        r = httpx.get(url, params=params, timeout=TIMEOUT, follow_redirects=True)
        r.raise_for_status()
        return r.json()
    except (httpx.HTTPError, ValueError):
        raise Unavailable from None


def _words(text):
    return re.findall(r"[^\W_]+", text.casefold())


def _item(concept):
    """A registry concept as a product, or None when it is not a medicine for people."""
    x = concept.get("extras") or {}
    name, form = (x.get("trade_name") or "").strip(), (x.get("dosage_form") or "").strip()
    if (concept.get("concept_class") != "Drug" or concept.get("retired") or not name
            or form.casefold() in NOT_FOR_PATIENTS or "vet" in _words(name)):
        return None
    # the registry writes "Hydrochlorothiazide + Losartan Potassium  25 mg + 100 mg": two spaces before the strength
    generic, _, strength = (x.get("generic_content_raw") or "").strip().partition("  ")
    return {"name": name, "ingredients": [g.strip() for g in generic.split(" + ") if g.strip()], "strength": strength.strip(),
            "form": form, "company": (x.get("company") or "").split(",")[0].strip()}  # without the factory's town


@lru_cache(maxsize=256)
def _search(query, day):
    said = _words(query)
    names = [w for w in said if len(w) >= 3 and not w[0].isdigit() and w not in FORM_WORDS]
    numbers = {w for w in said if w[0].isdigit()}
    if not names:
        return {"items": [], "more": False}
    with ThreadPoolExecutor(2) as pool:  # by brand, and by ingredient (one word: the registry reads several as "any of")
        found = pool.map(lambda p: _get(REGISTRY, verbose="true", **p),
                         ({"q": query, "limit": 50}, {"extras.generic_content_raw": max(names, key=len), "limit": 100}))
        concepts = [c for page in found for c in page]
    products = {}
    for item in filter(None, map(_item, concepts)):
        brand, inside = _words(item["name"]), _words(" ".join(item["ingredients"]))
        in_brand = sum(any(b.startswith(n) for b in brand) for n in names)
        in_generic = sum(any(i.startswith(n) for i in inside) for n in names)
        if not in_brand and not in_generic:
            continue  # the registry also answers with names that only sound alike
        same = sum(n in brand for n in names)
        fits = len(numbers & set(_words(item["name"] + " " + item["strength"])))
        rank = (-same, -in_brand, -in_generic, -fits, len(brand), len(item["ingredients"]))
        key = tuple(str(v).casefold() for v in item.values())
        products.setdefault(key, (rank, item))
    ordered = [item for _, item in sorted(products.values(), key=lambda p: p[0])]
    return {"items": ordered[:MAX_ITEMS], "more": len(ordered) > MAX_ITEMS}


def search(query):
    """Registered products whose brand or ingredient matches, closest first. Never one chosen answer: the patient picks."""
    return _search(" ".join(query.split()).casefold(), date.today())


@lru_cache(maxsize=256)
def _similar(written, day):
    said = _words(written)
    names = [w for w in said if re.fullmatch(r"[a-z]{4,}", w) and w not in FORM_WORDS]
    if not names:
        return []
    name = names[0]
    extra = [w for w in said if re.fullmatch(r"[a-z]{2,3}", w) and w not in FORM_WORDS and w not in FORM_OF]  # XR, SR, DS
    form = next((FORM_OF.get(w, w) for w in said if w in FORM_WORDS or w in FORM_OF), None)
    strength = next(("".join(m.split()) for m in re.findall(r"\d+(?:\.\d+)?\s*(?:mg|mcg|gm|g|ml)\b", written)), None)
    with ThreadPoolExecutor(4) as pool:  # a misread letter can be anywhere: the start, the middle and the end are each looked for
        pages = pool.map(lambda p: _get(REGISTRY, verbose="true", q=p[0], limit=p[1]),
                         ((name, 100), (name[:3] + "*", 1000), (f"*{name[1:5]}*", 300), ("*" + name[-4:], 300)))
        items = [i for i in map(_item, (c for page in pages for c in page)) if i]
    found = {}
    for item in items:
        # "Ceroclav 500": the number is a strength, and a strength is never taken from here
        brand = re.sub(r"[\s-]*\d.*$", "", item["name"]).strip()
        if not brand:
            continue
        alike = difflib.SequenceMatcher(None, name, _words(brand)[0]).ratio() if _words(brand) else 0
        if alike < ALIKE:
            continue
        one = found.setdefault((brand.casefold(), tuple(i.casefold() for i in item["ingredients"])),
                               {"name": brand, "ingredients": item["ingredients"], "forms": [], "strengths": [], "alike": alike})
        for field, value in (("forms", item["form"]), ("strengths", item["strength"])):
            if value and value not in one[field]:
                one[field].append(value)
    for one in found.values():
        words = _words(" ".join([one["name"], *one["forms"]]))
        one["extra"] = sum(w in words for w in extra)
        one["form_fits"] = any(form in _words(f) for f in one["forms"]) if form else None
        one["strength_fits"] = any(strength == "".join(s.casefold().split()) for s in one["strengths"]) if strength else None
    ordered = sorted(found.values(), key=lambda o: (-o["extra"], o["form_fits"] is False, o["strength_fits"] is False, -o["alike"], o["name"]))
    return [{k: v for k, v in o.items() if k not in ("alike", "extra")} for o in ordered[:MAX_SIMILAR]]


def similar(written):
    """Registered names that look like a medicine name as it was read, for the patient to compare with the paper. Never one
    answer, and never a correction. form_fits, strength_fits: whether what the paper says of it is registered under that
    name; None when the paper says nothing. No strength or dose is suggested."""
    return _similar(" ".join(written.split()).casefold(), date.today())


def _ending(form):
    return next((ending for pattern, ending in USES if re.search(pattern, form.casefold())), None)


@lru_cache(maxsize=512)
def _base(ingredient, day):
    """(RxNorm's id, its name) for the ingredient without its salt, or None when RxNorm does not know it as one ingredient."""
    ids = _get(RXNORM + "rxcui.json", name=ingredient, search=2).get("idGroup", {}).get("rxnormId") or []
    base = {}
    for rxcui in ids[:3]:
        groups = _get(f"{RXNORM}rxcui/{rxcui}/related.json", tty="IN").get("relatedGroup", {}).get("conceptGroup") or []
        base.update((p["rxcui"], p["name"]) for g in groups for p in g.get("conceptProperties") or [])
    return next(iter(base.items())) if len(base) == 1 else None


@lru_cache(maxsize=512)
def _pages(ingredient, day):
    """(MedlinePlus's own name for the ingredient, its pages), or None when RxNorm does not know it as one ingredient."""
    if not (base := _base(ingredient, day)):
        return None
    rxcui, name = base
    feed = _get(MEDLINEPLUS, **{"mainSearchCriteria.v.cs": RXCUI, "mainSearchCriteria.v.c": rxcui,
                                "knowledgeResponseType": "application/json"}).get("feed", {})
    return name.casefold(), feed.get("entry") or []


@lru_cache(maxsize=512)
def _antibiotic(ingredient, day):
    if not (base := _base(ingredient, day)):
        return False
    found = _get(RXNORM + "rxclass/class/byRxcui.json", rxcui=base[0], relaSource="ATC").get("rxclassDrugInfoList") or {}
    return any(c["minConcept"]["rxcui"] == base[0] and c["rxclassMinConceptItem"]["classId"].startswith(ANTIBIOTICS)
               for c in found.get("rxclassDrugInfo") or [])  # the others are mixtures that contain it


def _marked(ingredient):
    """True only when the source says so. False also covers "not known": the page says that no mark proves nothing."""
    try:
        return _antibiotic(ingredient.casefold(), date.today())
    except Unavailable:
        return False


def _about(ingredient, form):
    ending, found = _ending(form), None
    if ending is not None and (pages := _pages(ingredient.casefold(), date.today())):
        name, entries = pages
        found = next((e for e in entries if e["title"]["_value"].casefold() == name + ending), None)
    nothing = {"ingredient": ingredient, "title": None, "summary": None, "url": None, "antibiotic": _marked(ingredient)}
    if not found:
        return nothing
    url = found["link"][0]["href"].split("?")[0]
    text = " ".join(html.unescape(re.sub(r"<[^>]*>", " ", found["summary"]["_value"])).split())
    if not text or not url.startswith("https://medlineplus.gov/"):
        return nothing
    return {**nothing, "title": found["title"]["_value"], "summary": text, "url": url}


def about(ingredients, form):
    """For each ingredient, what MedlinePlus says it is used for, or nulls when there is no exact page for this use."""
    try:
        with ThreadPoolExecutor(4) as pool:
            return list(pool.map(lambda i: _about(i, form), ingredients[:MAX_INGREDIENTS]))
    except (KeyError, IndexError, TypeError, AttributeError):  # an answer in a shape we do not know
        raise Unavailable from None


@lru_cache(maxsize=256)
def _brands(ingredients, strength, form, day):
    word = max(_words(" ".join(ingredients)), key=len, default="")
    if len(word) < 3:
        return {"items": [], "more": False}
    page = _get(REGISTRY, verbose="true", limit=PAGE, **{"extras.generic_content_raw": word, "extras.dosage_form": form})
    plain = lambda text: "".join(text.casefold().split())  # noqa: E731
    same = {(i["name"].casefold(), i["company"].casefold()): {"name": i["name"], "company": i["company"]}
            for i in filter(None, map(_item, page))
            if [plain(x) for x in i["ingredients"]] == [plain(x) for x in ingredients]
            and plain(i["strength"]) == plain(strength) and plain(i["form"]) == plain(form)}
    items = [same[k] for k in sorted(same)]
    return {"items": items[:MAX_BRANDS], "more": len(items) > MAX_BRANDS or len(page) >= PAGE}


def brands(ingredients, strength, form):
    """Registered products with exactly these ingredients, this strength and this form, by name. A fact of the registry, not a
    suggestion to change: a different salt or wording is not listed, and whether one may replace another is not said."""
    return _brands(tuple(ingredients), strength, form, date.today())


UNITS = {"mg", "mcg", "gm", "g", "ml", "iu"}


def _brand_words(name):
    return tuple(w for w in _words(name) if not w[0].isdigit() and w not in FORM_WORDS and w not in FORM_OF and w not in UNITS)


def _inside(written):
    """What a medicine of this written name contains for certain: the ingredients that every registered product of exactly that
    name has (some Napa also has caffeine; every Napa has paracetamol). Empty when the name is not found."""
    said = _brand_words(written)
    items = search(written[:100])["items"]
    products = [p["ingredients"] for p in items if said and _brand_words(p["name"]) == said]
    if products:
        return [i for i in products[0] if all(i in p for p in products)]
    return list(dict.fromkeys(i for p in items for i in p["ingredients"] if said and tuple(_words(i)) == said))  # the ingredient itself


def shared(names):
    """Which of these written names contain the same ingredient, under two different names. {"shared": [{"ingredient", "names"}],
    "unknown": [names that could not be looked up]}. The same name twice is not listed."""
    names = list(dict.fromkeys(names))[:MAX_NAMES]
    today = date.today()
    with ThreadPoolExecutor(8) as pool:
        insides = list(pool.map(_inside, names))
        parts = sorted({i for inside in insides for i in inside})
        bases = dict(zip(parts, pool.map(lambda i: _base(i.casefold(), today), parts)))
    groups = {}
    for name, inside in zip(names, insides):
        for part in inside:
            base = bases[part]
            groups.setdefault(base[0] if base else part.casefold(), []).append((part, name))
    return {"shared": [{"ingredient": g[0][0], "names": list(dict.fromkeys(n for _, n in g))} for g in groups.values()
                       if len({_brand_words(n) for _, n in g}) > 1],
            "unknown": [n for n, inside in zip(names, insides) if not inside]}
