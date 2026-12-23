"""What is this medicine? (2026-12-23). The public sources are stubbed: no test reaches the network. Names are SYNTH placeholders,
except that the shapes (salts, two spaces before a strength, several pages for one ingredient) are as the real sources answer."""
import httpx
import pytest

from swasthyoid import medicines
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
        self.pages = [page("Othersynth"), page("Synthol Injection", "By injection."), page("Synthol")]

    def get(self, url, params=None, **_):
        self.asked.append((url, params))
        if self.down:
            raise httpx.ConnectError("down")
        if url == medicines.REGISTRY:
            body = self.brands if "q" in params else self.by_ingredient
        elif url.endswith("rxcui.json"):
            body = {"idGroup": {"rxnormId": self.ids[params["name"]]} if params["name"] in self.ids else {}}
        elif url.startswith(medicines.RXNORM):
            body = {"relatedGroup": {"conceptGroup": [{"tty": "IN", "conceptProperties": [
                {"rxcui": i, "name": n} for i, n in self.base[url.split("/")[-2]]]}]}}
        else:
            body = {"feed": {"entry": self.pages}}
        return httpx.Response(200, json=body, request=httpx.Request("GET", url))


@pytest.fixture
def sources(monkeypatch):
    medicines._search.cache_clear()
    medicines._pages.cache_clear()
    s = Sources()
    monkeypatch.setattr(medicines.httpx, "get", s.get)
    yield s
    medicines._search.cache_clear()
    medicines._pages.cache_clear()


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
         "url": "https://medlineplus.gov/druginfo/meds/a1.html"}]


@pytest.mark.parametrize("form,title", [("Capsule", "Synthol"), ("IV Infusion", "Synthol Injection"), ("Cream", None), ("Eye Drops", None),
                                        ("Inhalation Capsule", None), ("Vaginal Tablet", None), ("Eye Ointment", None), ("Synth form", None)])
def test_the_page_must_be_for_the_way_the_product_is_used(sources, form, title):
    assert medicines.about(["Synthol"], form)[0]["title"] == title


def test_no_description_when_the_ingredient_is_unknown_or_not_one(sources):
    for ingredient in ("Unknown", "Twofold"):
        assert medicines.about([ingredient], "Tablet") == [{"ingredient": ingredient, "title": None, "summary": None, "url": None}]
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
    calls = (("search", {"query": " Synbrand "}), ("about", {"ingredients": ["Synthol"], "form": "Tablet"}))
    for path, body in calls:
        assert api.http.post(f"{V1}/medicines/{path}", json=body).status_code == 401
        for staff in (b5.doctor, b5.verifier, b5.reviewer, b5.admin):
            assert api.http.post(f"{V1}/medicines/{path}", headers=staff, json=body).status_code == 403
    assert sources.asked == []
    found, told = (api.http.post(f"{V1}/medicines/{path}", headers=b5.patient, json=body) for path, body in calls)
    assert (found.status_code, found.json()["items"][0]["name"]) == (200, "Synbrand")
    assert (told.status_code, told.json()["items"][0]["title"]) == (200, "Synthol")
    assert {str(v) for _, p in sources.asked for v in p.values()} == {
        "synbrand", "50", "100", "true", "synthol", "2", "IN", "1", medicines.RXCUI, "application/json"}


def test_bad_input_is_refused_and_a_silent_source_is_a_503(api, b5, sources):  # noqa: F811
    post = lambda path, body: api.http.post(f"{V1}/medicines/{path}", headers=b5.patient, json=body)  # noqa: E731
    for body in ({"query": " a "}, {"query": "x" * 101}, {}):
        assert post("search", body).status_code == 422
    for body in ({"ingredients": [], "form": ""}, {"ingredients": ["x" * 201], "form": ""}, {"ingredients": ["x"] * 41, "form": ""}):
        assert post("about", body).status_code == 422
    sources.down = True
    r = post("search", {"query": "synbrand"})
    assert (r.status_code, r.json()["code"]) == (503, "medicine_source_unavailable")
