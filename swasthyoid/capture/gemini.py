"""Google Gemini as the cloud-AI provider for extraction (owner decision 2026-12-16, DECISIONS.md Q5).

extraction._cloud_ai calls the provider only for a patient who opted in (patients.cloud_ai_opt_in), only after the OCR,
and only for fields the OCR could not read well; it writes the `cloud_ai.send` audit entry first. Every answer then goes
through the same checks as an OCR reading, and the patient confirms every field before anything reaches the timeline.

Off unless GEMINI_API_KEY is set. GEMINI_MODEL picks the model (default gemini-3.8-flash). The key travels only in the
x-goog-api-key header, never in a URL or a log line. On the free tier Google may use what is sent to improve its
products: synthetic documents only.
"""
import base64
import json
import logging
import os
import re

import httpx

log = logging.getLogger(__name__)

URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
TIMEOUT = 90.0  # seconds; well inside the extraction lease (5 minutes)
PROMPT = (
    "You read a photo of a medical document from Bangladesh. It may be printed or handwritten, in Bangla, English or "
    "both. Fill every field in the schema with the text exactly as written on the page: do not translate, correct, "
    "expand abbreviations or guess. Keep doses as written, for example 1+0+1. Write dates as DD/MM/YYYY. If a field is "
    "not on the page or you cannot read it, set value to null and confidence to 0. One row per medicine or test, in "
    "page order. confidence is your probability, from 0 to 1, that value is exactly what is written."
)
_LEAF = {"type": "OBJECT", "required": ["value", "confidence"],
         "properties": {"value": {"type": "STRING", "nullable": True}, "confidence": {"type": "NUMBER"}}}


class ProviderError(Exception):
    """No usable answer; args[0] is a reason code, never document content."""


def _schema(spec):
    properties = {name: {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {sub: _LEAF for sub in kind[0]}}}
                  if isinstance(kind, list) else _LEAF for name, kind in spec.items()}
    return {"type": "OBJECT", "properties": properties}


def _media_type(page):
    return "image/png" if page.startswith(b"\x89PNG") else "image/jpeg"  # uploads are only JPEG or PNG (documents.py)


def _pick(answer, path):
    """answer["medications"][0]["dose_instruction"] for "medications[0].dose_instruction"; None when absent."""
    node = answer
    for key, index in re.findall(r"([^.\[\]]+)(?:\[(\d+)\])?", path):
        node = node.get(key) if isinstance(node, dict) else None
        if index:
            node = node[int(index)] if isinstance(node, list) and int(index) < len(node) else None
    return node


def _reason(response):
    """Google's error as one line: status, reasons from details, message. Falls back to the raw body."""
    try:
        error = response.json()["error"]
        reasons = [d["reason"] for d in error.get("details", []) if isinstance(d, dict) and "reason" in d]
        return " ".join(str(x) for x in [error.get("status", ""), *reasons, error.get("message", "")] if x)
    except (ValueError, KeyError, TypeError, AttributeError):
        return response.text.replace("\n", " ")


def provider(*, client=None, schemas=None):
    """ai(pages, doc_type, paths) -> {path: answer} for extraction._cloud_ai, or None when GEMINI_API_KEY is not set.
    Raises ProviderError for any failure; the caller then leaves the fields for the patient to type."""
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        return None
    model = os.environ.get("GEMINI_MODEL", "").strip() or "gemini-3.8-flash"
    if schemas is None:
        from swasthyoid.capture.extraction import SCHEMAS as schemas  # imported here: extraction imports nothing from us

    def ask(pages, text, schema=None, limit=TIMEOUT):
        """(the JSON object answered, the model) for one prompt over the pages; schema constrains the answer if given."""
        parts = [{"text": text}] + [{"inline_data": {"mime_type": _media_type(p), "data": base64.b64encode(p).decode()}}
                                    for p in pages]
        body = {"contents": [{"role": "user", "parts": parts}],
                "generationConfig": {"temperature": 0, "responseMimeType": "application/json"}}
        if schema is not None:
            body["generationConfig"]["responseSchema"] = schema
        http = client or httpx.Client(timeout=min(TIMEOUT, limit))
        try:
            r = http.post(URL.format(model=model), headers={"x-goog-api-key": key}, json=body)
        except httpx.HTTPError as e:
            raise ProviderError(type(e).__name__) from None
        finally:
            if client is None:
                http.close()
        if r.status_code != 200:
            # 429 is the free tier's limit; 403 is the key or project (API off, key restricted). Google's error says which.
            # The body is Google's error, not the document; the key is masked anyway and the line is capped.
            log.warning("gemini refused: status=%d %s", r.status_code, _reason(r).replace(key, "***")[:600])
            raise ProviderError(f"status_{r.status_code}")
        try:
            answer = json.loads(r.json()["candidates"][0]["content"]["parts"][0]["text"])
        except (ValueError, KeyError, IndexError, TypeError):
            raise ProviderError("unreadable_answer") from None
        if not isinstance(answer, dict):
            raise ProviderError("unreadable_answer")
        return answer, model

    def ai(pages, doc_type, paths):
        answer, _ = ask(pages, PROMPT, _schema(schemas[doc_type]))
        return {path: got for path in paths if (got := _pick(answer, path)) is not None}

    ai.read, ai.model = ask, model  # the whole-document reading (capture/reading.py): read(pages, prompt)
    return ai
