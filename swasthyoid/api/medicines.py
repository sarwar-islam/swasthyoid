"""What is this medicine? (owner decision 2026-12-23): general facts from public sources for a signed-in patient.

POST /medicines/search, POST /medicines/similar, POST /medicines/about. POST, so that a medicine's name never lands in a URL or an access log. No
patient data is read or written, so there is no consent or audit step; signing in keeps the public sources from being
used through us.
"""
from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, StringConstraints

from swasthyoid import medicines
from swasthyoid.api.deps import ApiError, require

router = APIRouter(dependencies=[Depends(require("patient"))])


class Search(BaseModel):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=100)]


class About(BaseModel):
    ingredients: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]] = Field(
        min_length=1, max_length=40)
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
