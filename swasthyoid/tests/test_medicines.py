"""What is this medicine? (2026-12-23). The public sources are stubbed: no test reaches the network. Names are SYNTH placeholders,
except that the shapes (salts, two spaces before a strength, several pages for one ingredient) are as the real sources answer."""
import httpx
import pytest

from swasthyoid import labtests, medicines
from swasthyoid.tests.test_api_b2 import cast  # noqa: F401
from swasthyoid.tests.test_api_b5 import b5  # noqa: F401
from swasthyoid.tests.test_api_m1 import V1, api, people  # noqa: F401


def product(name, generic, form="Tablet", company="Synth Pharma Ltd., Pabna", cls="Drug", retired=False):
    return {"concept_class": cls, "retired": retired, "extras": {"trade_name": name, "generic_content_raw": generic,
                                                               "dosage_form": form, "company": company}}


def page(title, summary="Synthol is used for <b>synthetic</b>&nbsp;tests.", href="https://medlineplus.gov/druginfo/meds/a1.html?utm_source=x"):
    return {"title": {"_value": title}, "summary": {"_value": summary}, "link": [{"href": href}]}


class Sources:
    """Stands in for httpx.get; `asked` keeps every request."""

    def __init__(self):
        self.asked, self.down = [], False
        self.brands, self.by_ingredient = [], []
        self.ids = {"synthol hydrochloride": ["10"], "synthol": ["1"], "twofold": ["1", "2"]}
        self.base = {"10": [("1", "synthol")], "1": [("1", "synthol")], "2": [("2", "othersynth")]}
        self.classes = {}  # RxNorm id -> [(id the class belongs to, ATC class)]
        self.pages = [page("Othersynth"), page("Synthol Injection", "By injection."), page("Synthol")]

    def get(self, url, params=None, **_):
        self.asked.append((url, params))
        if self.down:
            raise httpx.ConnectError("down")
        if url == medicines.REGISTRY:
            body = self.brands if "q" in params else self.by_ingredient
        elif url.endswith("rxcui.json"):
            body = {"idGroup": {"rxnormId": self.ids[params["name"]]} if params["name"] in self.ids else {}}
        elif "rxclass" in url:
            body = {"rxclassDrugInfoList": {"rxclassDrugInfo": [{"minConcept": {"rxcui": i}, "rxclassMinConceptItem": {"classId": c}}
                                                                for i, c in self.classes[params["rxcui"]]]}} if params["rxcui"] in self.classes else {}
        elif url.startswith(medicines.RXNORM):
            body = {"relatedGroup": {"conceptGroup": [{"tty": "IN", "conceptProperties": [
                {"rxcui": i, "name": n} for i, n in self.base[url.split("/")[-2]]]}]}}
        else:
            body = {"feed": {"entry": self.pages}}
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


@pytest.fixture
def sources(monkeypatch):
    caches = (medicines._search, medicines._pages, medicines._similar, medicines._base, medicines._antibiotic, medicines._brands, labtests._about)
    for c in caches:
        c.cache_clear()
    s = Sources()
    monkeypatch.setattr(medicines.httpx, "get", s.get)
    yield s
    for c in caches:
        c.cache_clear()


def names(query):
    return [i["name"] for i in medicines.search(query)["items"]]


def test_a_product_is_split_into_its_parts(sources):
    sources.brands = [product("Synbrand", "Synthol + Othersynth  25 mg + 100 mg/5 ml", "Syrup")]
    assert medicines.search("synbrand") == {"more": False, "items": [
        {"name": "Synbrand", "ingredients": ["Synthol", "Othersynth"], "strength": "25 mg + 100 mg/5 ml", "form": "Syrup",
         "company": "Synth Pharma Ltd."}]}


def test_the_closest_products_come_first_and_every_strength_is_kept(sources):
    sources.brands = [product("Synbrandex", "Other  5 mg"), product("Synbrand Plus", "Synthol  5 mg"), product("Synbrand", "Synthol  250 mg"),
                      product("Synbrand", "Synthol  500 mg"), product("Synbrand", "Synthol  500 mg", company="Synth Pharma Ltd., Gazipur"),
                      product("Unrelated ER Tab", "Nothing  500 mg")]
    items = medicines.search("Tab. Synbrand 500 mg")["items"]
    assert [(i["name"], i["strength"]) for i in items] == [("Synbrand", "500 mg"), ("Synbrand", "250 mg"), ("Synbrand Plus", "5 mg"),
                                                           ("Synbrandex", "5 mg")]


def test_an_ingredient_finds_its_brands_but_not_a_name_that_only_contains_it(sources):
    sources.by_ingredient = [product("Brand A", "Synthol  5 mg"), product("Brand B", "Esosynthol  5 mg")]
    assert names("synthol") == ["Brand A"]


def test_animal_and_factory_entries_are_left_out(sources):
    sources.brands = [product("Synbrand Vet", "Synthol  1 gm"), product("Synbrand", "Synthol  1 gm", "Bolus"),
                      product("Synbrand", "Synthol  100 %", "Raw Materials"), product("Synbrand", "Synthol", cls="Ingredient"),
                      product("Synbrand", "Synthol  5 mg", retired=True)]
    assert names("synbrand") == []


def test_a_long_list_is_cut_and_says_so(sources):
    sources.brands = [product("Synbrand", f"Synthol  {n} mg") for n in range(medicines.MAX_ITEMS + 1)]
    found = medicines.search("synbrand")
    assert (len(found["items"]), found["more"]) == (medicines.MAX_ITEMS, True)


def test_a_salt_gets_its_own_ingredients_page_not_the_first_answer(sources):
    assert medicines.about(["Synthol Hydrochloride"], "Tablet") == [
        {"ingredient": "Synthol Hydrochloride", "title": "Synthol", "summary": "Synthol is used for synthetic tests.",
         "url": "https://medlineplus.gov/druginfo/meds/a1.html", "antibiotic": False}]


@pytest.mark.parametrize("form,title", [("Capsule", "Synthol"), ("IV Infusion", "Synthol Injection"), ("Cream", None), ("Eye Drops", None),
                                        ("Inhalation Capsule", None), ("Vaginal Tablet", None), ("Eye Ointment", None), ("Synth form", None)])
def test_the_page_must_be_for_the_way_the_product_is_used(sources, form, title):
    assert medicines.about(["Synthol"], form)[0]["title"] == title


def test_no_description_when_the_ingredient_is_unknown_or_not_one(sources):
    for ingredient in ("Unknown", "Twofold"):
        assert medicines.about([ingredient], "Tablet") == [{"ingredient": ingredient, "title": None, "summary": None, "url": None, "antibiotic": False}]
    sources.pages = [page("Synthol", href="https://example.org/a")]
    assert medicines.about(["Synthol"], "Tablet")[0]["url"] is None  # only MedlinePlus's own pages are linked


def test_an_answer_of_an_unknown_shape_is_unavailable_and_never_cached(sources):
    sources.pages = [{"title": None}]
    with pytest.raises(medicines.Unavailable):
        medicines.about(["Synthol"], "Tablet")
    sources.down = True
    with pytest.raises(medicines.Unavailable):
        medicines.search("synbrand")
    sources.down, sources.brands = False, [product("Synbrand", "Synthol  5 mg")]
    assert names("synbrand") == ["Synbrand"]


# ---- over HTTP

def test_only_a_signed_in_patient_asks_and_only_the_name_leaves(api, b5, sources):  # noqa: F811
    sources.brands = [product("Synbrand", "Synthol  5 mg")]
    calls = (("search", {"query": " Synbrand "}), ("similar", {"query": "Tab. Synbrend"}), ("about", {"ingredients": ["Synthol"], "form": "Tablet"}))
    for path, body in calls:
        assert api.http.post(f"{V1}/medicines/{path}", json=body).status_code == 401
        for staff in (b5.doctor, b5.verifier, b5.reviewer, b5.admin):
            assert api.http.post(f"{V1}/medicines/{path}", headers=staff, json=body).status_code == 403
    assert sources.asked == []
    found, near, told = (api.http.post(f"{V1}/medicines/{path}", headers=b5.patient, json=body) for path, body in calls)
    assert (found.status_code, found.json()["items"][0]["name"]) == (200, "Synbrand")
    assert (near.status_code, [i["name"] for i in near.json()["items"]]) == (200, ["Synbrand"])
    assert (told.status_code, told.json()["items"][0]["title"]) == (200, "Synthol")
    assert {str(v) for _, p in sources.asked for v in p.values()} == {
        "synbrand", "50", "100", "synbrend", "syn*", "*ynbr*", "*rend", "1000", "300", "true", "synthol", "2", "IN", "1", "ATC", medicines.RXCUI, "application/json"}


def test_bad_input_is_refused_and_a_silent_source_is_a_503(api, b5, sources):  # noqa: F811
    post = lambda path, body: api.http.post(f"{V1}/medicines/{path}", headers=b5.patient, json=body)  # noqa: E731
    for body in ({"query": " a "}, {"query": "x" * 101}, {}):
        assert post("search", body).status_code == 422
    for body in ({"ingredients": [], "form": ""}, {"ingredients": ["x" * 201], "form": ""}, {"ingredients": ["x"] * 41, "form": ""}):
        assert post("about", body).status_code == 422
    sources.down = True
    for path in ("search", "similar"):
        r = post(path, {"query": "synbrand"})
        assert (r.status_code, r.json()["code"]) == (503, "medicine_source_unavailable")


def test_near_names_are_offered_with_what_is_in_them_and_never_one_answer(sources):
    sources.brands = [product("Synorma", "Hormonol  2 mg"), product("Synova", "Synthol  500 mg"), product("Synova XR", "Synthol  665 mg", "Xr Tablet"),
                      product("Synova 250", "Synthol  250 mg", "Suppository"), product("Faraway", "Synthol  5 mg"), product("Synovet Vet", "Synthol  5 mg")]
    got = medicines.similar("Tab. Synom XR [?] 500 mg")
    assert [(o["name"], o["ingredients"]) for o in got] == [("Synova XR", ["Synthol"]), ("Synova", ["Synthol"]), ("Synorma", ["Hormonol"])]
    synova = got[1]
    assert synova["forms"] == ["Tablet", "Suppository"] and synova["strengths"] == ["500 mg", "250 mg"]  # what is registered, not a dose
    assert synova["form_fits"] is True and synova["strength_fits"] is True and got[2]["strength_fits"] is False


def test_the_form_on_the_paper_decides_the_order_also_with_a_letter_lost(sources):
    sources.brands = [product("Syncoril", "Synthol  1 gm/vial", "Injection"), product("Syncoral", "Synthol  5 mg")]
    assert [(o["name"], o["form_fits"]) for o in medicines.similar("(ab. Syncorin (OVD)")] == [("Syncoral", True), ("Syncoril", False)]
    assert all(o["strength_fits"] is None for o in medicines.similar("(ab. Syncorin (OVD)"))


def test_nothing_is_looked_up_for_a_name_the_registry_cannot_hold_and_only_the_name_leaves(sources):
    assert medicines.similar("ট্যাব. নমুনা") == [] and medicines.similar("HHI- 91") == [] and sources.asked == []
    medicines.similar("Tab. Synom 500 mg")
    assert {p["q"] for _, p in sources.asked} == {"synom", "syn*", "*ynom*", "*ynom"}


# ---- the same content, the same ingredient, an antibiotic (2026-12-26)

def test_only_products_with_the_very_same_content_are_listed(sources):
    sources.by_ingredient = [product("Zeta", "Synthol  20 mg", "Capsule"), product("Alpha", "Synthol  20  mg", "Capsule"), product("Alpha", "Synthol  20 mg", "Capsule"),
                             product("Weak", "Synthol  10 mg", "Capsule"), product("Pill", "Synthol  20 mg"), product("Salt", "Synthol Hydrochloride  20 mg", "Capsule"),
                             product("Mix", "Othersynth + Synthol  5 mg + 20 mg", "Capsule"), product("Zeta Vet", "Synthol  20 mg", "Capsule")]
    assert medicines.brands(["Synthol"], "20 mg", "Capsule") == {"more": False, "items": [
        {"name": n, "company": "Synth Pharma Ltd."} for n in ("Alpha", "Zeta")]}
    assert [i["name"] for i in medicines.brands(["Othersynth", "Synthol"], "5 mg + 20 mg", "Capsule")["items"]] == ["Mix"]


def test_a_full_page_from_the_registry_is_never_called_the_whole_list(sources, monkeypatch):
    monkeypatch.setattr(medicines, "PAGE", 1)
    sources.by_ingredient = [product("Alpha", "Synthol  20 mg")]
    assert medicines.brands(["Synthol"], "20 mg", "Tablet")["more"] is True


def test_two_names_with_one_ingredient_are_found_also_through_a_salt(sources):
    sources.brands = [product("Synbrand", "Synthol  20 mg"), product("Twinex 20", "Othersynth + Synthol Hydrochloride  5 mg + 20 mg"),
                      product("Loner", "Lonely  5 mg")]
    got = medicines.shared(["Tab. Synbrand 20 mg", "Twinex", "Loner", "SYNBRAND 10", "Nosuch", "\u09a8\u09be\u09aa\u09be"])
    assert got == {"shared": [{"ingredient": "Synthol", "names": ["Tab. Synbrand 20 mg", "Twinex", "SYNBRAND 10"]}],
                   "unknown": ["Nosuch", "\u09a8\u09be\u09aa\u09be"]}
    assert medicines.shared(["Tab. Synbrand 20 mg", "SYNBRAND 10"])["shared"] == []  # one medicine written twice


def test_a_name_with_several_products_counts_only_what_all_of_them_contain(sources):
    sources.brands = [product("Synbrand", "Synthol  20 mg"), product("Synbrand", "Othersynth + Synthol  5 mg + 20 mg"), product("Extra", "Othersynth  5 mg"),
                      product("Torn", "Synthol  5 mg"), product("Torn", "Othersynth  5 mg")]
    assert medicines.shared(["Synbrand", "Extra", "Torn"]) == {"shared": [], "unknown": ["Torn"]}


def test_an_antibiotic_is_marked_by_the_ingredients_own_class_only(sources):
    marked = lambda: medicines.about(["Synthol Hydrochloride"], "Tablet")[0]["antibiotic"]  # noqa: E731
    sources.classes = {"1": [("99", "J01CA"), ("1", "N02BE")]}  # 99 is a mixture that contains it
    assert marked() is False
    medicines._antibiotic.cache_clear()
    sources.classes = {"1": [("1", "D06BX"), ("1", "J01XD")]}
    assert marked() is True


# ---- lab tests

CREATININE = "lab-tests/creatinine-test"
TEST_PAGE = """<h2>What is a synth test?</h2><p>It <a href="x">measures</a> synth&nbsp;levels.</p><h2>What is it used for?</h2><p>To help:</p>
<ul><li>Check <b>synth</b></li><li>Follow synth</li></ul><h2>What do the results mean?</h2><p>SECRET high is bad.</p>"""


def test_a_lab_test_shows_what_it_is_and_is_for_but_not_what_a_result_means(sources):
    sources.pages = [page("Kidney Tests", TEST_PAGE, "https://medlineplus.gov/kidneytests.html"),
                     page("Creatinine Test", TEST_PAGE, f"https://medlineplus.gov/{CREATININE}/?utm_source=x")]
    assert labtests.about(CREATININE) == {"title": "Creatinine Test", "url": f"https://medlineplus.gov/{CREATININE}", "parts": [
        {"heading": "What is a synth test?", "lines": ["It measures synth levels."]},
        {"heading": "What is it used for?", "lines": ["To help:", "\u2022 Check synth", "\u2022 Follow synth"]}]}


def test_another_page_is_never_shown_for_a_lab_test(sources):
    sources.pages = [page("Kidney Tests", TEST_PAGE, "https://medlineplus.gov/kidneytests.html")]
    assert labtests.about(CREATININE) == {"title": None, "parts": [], "url": None}


def test_the_table_of_lab_tests_has_one_code_a_page_and_both_names():
    codes = [t[0] for t in labtests.TESTS.values()]
    assert len(set(codes)) == len(codes) and all(t["name"] and t["name_bn"] for t in labtests.listing())


def test_the_new_routes_are_for_a_signed_in_patient(api, b5, sources):  # noqa: F811
    sources.brands = [product("Synbrand", "Synthol  5 mg"), product("Twinex", "Synthol  5 mg")]
    sources.by_ingredient = [product("Synbrand", "Synthol  5 mg")]
    sources.pages = [page("Creatinine Test", TEST_PAGE, f"https://medlineplus.gov/{CREATININE}")]
    calls = (("POST", "medicines/brands", {"ingredients": ["Synthol"], "strength": "5 mg", "form": "Tablet"}),
             ("POST", "medicines/shared", {"names": ["Synbrand", "Twinex"]}), ("POST", "lab-tests/about", {"id": CREATININE}), ("GET", "lab-tests", None))
    ask = lambda headers=None: [api.http.request(m, f"{V1}/{p}", headers=headers, json=b) for m, p, b in calls]  # noqa: E731
    assert [r.status_code for r in ask()] == [401] * 4 and [r.status_code for r in ask(b5.doctor)] == [403] * 4 and sources.asked == []
    brands, shared, test, tests = ask(b5.patient)
    assert brands.json()["items"] == [{"name": "Synbrand", "company": "Synth Pharma Ltd."}]
    assert shared.json()["shared"] == [{"ingredient": "Synthol", "names": ["Synbrand", "Twinex"]}]
    assert test.json()["title"] == "Creatinine Test" and CREATININE in [t["id"] for t in tests.json()]
    post = lambda p, b: api.http.post(f"{V1}/{p}", headers=b5.patient, json=b).status_code  # noqa: E731
    assert post("lab-tests/about", {"id": "../x"}) == 404
    assert post("medicines/shared", {"names": ["one"]}) == 422 and post("medicines/shared", {"names": ["x"] * 17}) == 422
    medicines._search.cache_clear()
    sources.down = True
    assert post("medicines/shared", {"names": ["Synbrand", "Twinex"]}) == 503  # never an empty, reassuring list
