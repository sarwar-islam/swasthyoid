"""Groq as the cloud-AI provider for extraction (owner decision 2026-12-16, DECISIONS.md Q5): the Gemini free tier refused
the owner's project, and Groq's free plan reads images without billing.

Same contract as gemini.provider: extraction._cloud_ai calls it only for a patient who opted in, only after the OCR, only
for fields the OCR could not read well, after writing the `cloud_ai.send` audit entry; every answer is checked like an OCR
reading and confirmed by the patient. Off unless GROQ_API_KEY is set; GROQ_MODEL picks the model (default
qwen/qwen3.8-27b). The key travels only in the Authorization header, never in a URL or a log line. Synthetic documents only.
"""
import base64
import io
import json
import logging
import os
import time

import httpx
from PIL import Image, ImageOps

from swasthyoid.capture.gemini import PROMPT, ProviderError, _pick

log = logging.getLogger(__name__)

URL = "https://api.groq.com/openai/v1/chat/completions"
TIMEOUT = 90.0  # seconds without a byte; OpenRouter sends blanks while a model works, so this alone is no limit
TOTAL_TIMEOUT = 240.0  # seconds for the whole reply; inside the extraction lease (5 minutes)
MAX_IMAGES = 3  # shortcut: Groq's model takes at most 3 images per request (kept for every provider); batch if needed
MAX_SIDE = 2000  # pixels; keeps a phone photo well under the request size limit and still sharp enough for handwriting
_LEAF = {"value": "text as written, or null", "confidence": 0.0}


def _shape(spec):
    """The JSON the model must answer with: every field as {value, confidence}; a list field as a list of such rows."""
    return {name: [{sub: _LEAF for sub in kind[0]}] if isinstance(kind, list) else _LEAF for name, kind in spec.items()}


def _jpeg(page):
    image = ImageOps.exif_transpose(Image.open(io.BytesIO(page))).convert("RGB")
    image.thumbnail((MAX_SIDE, MAX_SIDE))
    out = io.BytesIO()
    image.save(out, "JPEG", quality=90)
    return base64.b64encode(out.getvalue()).decode()


def _reason(response):
    """The provider's error as one line: type, code, message, and OpenRouter's upstream detail (metadata). Falls back to
    the raw body."""
    try:
        error = response.json()["error"]
        meta = error.get("metadata") if isinstance(error.get("metadata"), dict) else {}
        return " ".join(str(x) for x in [*(error.get(k) for k in ("type", "code", "message")),
                                          *(meta.get(k) for k in ("error_type", "provider_name", "raw"))] if x)
    except (ValueError, KeyError, TypeError, AttributeError):
        return response.text.replace("\n", " ")


def _answer(text, finish=None):
    """The JSON object in the model's reply, even if it is wrapped in a code fence or preceded by its reasoning.
    finish is the reply's finish_reason; the error code says why there is no object, never what the reply said."""
    try:
        return json.loads(text[text.index("{"):text.rindex("}") + 1])  # starts with "{": an object or a ValueError
    except ValueError:
        raise ProviderError("provider_error" if finish == "error" else "cut_off_answer" if finish == "length"
                            else "broken_json" if text.strip() else "empty_answer") from None


def provider(*, client=None, schemas=None):
    """ai(pages, doc_type, paths) -> {path: answer} for extraction._cloud_ai, or None when GROQ_API_KEY is not set."""
    return chat_provider("groq", URL, "GROQ_API_KEY", "GROQ_MODEL", "qwen/qwen3.8-27b", client=client, schemas=schemas)


def chat_provider(name, url, key_variable, model_variable, default_model, *, fallbacks=(), extra=None, client=None,
                  schemas=None):
    """The cloud-AI step over an OpenAI-style chat-completions API (Groq, OpenRouter): None when key_variable is not set.
    fallbacks are tried in order when the model fails or is busy (OpenRouter's `models` list);
    extra is added to the request body; a None in it takes that part out.
    Raises ProviderError for any failure; the caller then leaves the fields for the patient to type."""
    key = os.environ.get(key_variable, "").strip()
    if not key:
        return None
    model = (model_variable and os.environ.get(model_variable, "").strip()) or default_model
    if schemas is None:
        from swasthyoid.capture.extraction import SCHEMAS as schemas  # imported here: extraction imports nothing from us

    def ask(pages, text, limit=TOTAL_TIMEOUT):
        """(the JSON object answered, the model that answered) for one prompt over the pages, within limit seconds."""
        parts = [{"type": "text", "text": text}] + [
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + _jpeg(p)}} for p in pages[:MAX_IMAGES]]
        body = {"model": model, "temperature": 0, "response_format": {"type": "json_object"},
                "messages": [{"role": "user", "content": parts}], **(extra or {})}
        if fallbacks:
            body["models"] = list(dict.fromkeys([model, *fallbacks]))
        body = {k: v for k, v in body.items() if v is not None}
        http = client or httpx.Client(timeout=min(TIMEOUT, limit))
        started, chunks = time.monotonic(), []
        try:
            with http.stream("POST", url, headers={"Authorization": f"Bearer {key}"}, json=body) as r:
                for chunk in r.iter_bytes():
                    chunks.append(chunk)
                    if time.monotonic() - started > limit:
                        raise ProviderError("too_slow")
            r = httpx.Response(r.status_code, content=b"".join(chunks))
        except httpx.HTTPError as e:
            raise ProviderError(type(e).__name__) from None
        finally:
            if client is None:
                http.close()
        if r.status_code != 200:
            # 429 is the free plan's limit; 401 a wrong key. The error says which; the key is masked, the line capped.
            log.warning("%s refused: status=%d %s", name, r.status_code, _reason(r).replace(key, "***")[:600])
            raise ProviderError(f"status_{r.status_code}")
        try:
            reply = r.json()
            if reply.get("error"):  # OpenRouter can report the model's failure inside a 200
                log.warning("%s failed: %s", name, _reason(r).replace(key, "***")[:600])
                raise ProviderError("provider_error")
            choice = reply["choices"][0]
            content, finish = choice["message"]["content"], choice.get("finish_reason")
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise ProviderError("unreadable_answer") from None
        replied = reply.get("model") or model  # with fallbacks, the model that actually answered
        log.info("%s answered: model=%s", name, replied)
        return _answer(content if isinstance(content, str) else "", finish), replied

    def ai(pages, doc_type, paths):
        answer, _ = ask(pages, PROMPT + " Answer with one JSON object only, shaped exactly like this: "
                        + json.dumps(_shape(schemas[doc_type])))
        return {path: got for path in paths if (got := _pick(answer, path)) is not None}

    ai.read, ai.model = ask, model  # the whole-document reading (capture/reading.py): read(pages, prompt)
    return ai
