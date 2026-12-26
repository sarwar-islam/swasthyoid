"""What is this medicine, and what is this lab test? General facts from public sources for a signed-in patient (owner
decisions 2026-12-23 and 2026-12-26).

POST /medicines/search, /similar, /about, /brands and /shared; GET /lab-tests, POST /lab-tests/about. POST, so that a
medicine's name never lands in a URL or an access log. No patient data is read or written, so there is no consent or audit
step; signing in keeps the public sources from being used through us.
"""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, StringConstraints

from swasthyoid import labtests, medicines
from swasthyoid.api.deps import ApiError, require

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
router = APIRouter(dependencies=[Depends(require("patient"))])


class Search(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100)]


class About(BaseModel):
    ingredients: list[Text] = Field(min_length=1, max_length=40)
    form: str = Field(max_length=100)


def _ask(look, *args):
    try:
        return look(*args)
    except medicines.Unavailable:
        raise ApiError(503, "medicine_source_unavailable", "The medicine source did not answer. Try again later.")


@router.post("/medicines/search")
def search(body: Search):
    return _ask(medicines.search, body.query)


@router.post("/medicines/similar")
def similar(body: Search):
    return {"items": _ask(medicines.similar, body.query)}


@router.post("/medicines/about")
def about(body: About):
    return {"items": _ask(medicines.about, body.ingredients, body.form)}


class Content(BaseModel):
    ingredients: list[Text] = Field(min_length=1, max_length=40)
    strength: Text
    form: Text


class Names(BaseModel):
    names: list[Text] = Field(min_length=2, max_length=medicines.MAX_NAMES)


class LabTest(BaseModel):
    id: str = Field(max_length=100)


@router.post("/medicines/brands")
def brands(body: Content):
    return _ask(medicines.brands, body.ingredients, body.strength, body.form)


@router.post("/medicines/shared")
def shared(body: Names):
    return _ask(medicines.shared, body.names)


@router.get("/lab-tests")
def lab_tests():
    return labtests.listing()


@router.post("/lab-tests/about")
def lab_test(body: LabTest):
    if body.id not in labtests.TESTS:
        raise ApiError(404, "not_found", "No lab test with this id.")
    return _ask(labtests.about, body.id)
