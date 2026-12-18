"""The Groq provider for the cloud-AI step, against a fake HTTP server, and which provider the step picks.
Synthetic only; nothing leaves the machine."""
import base64
import io
import json

import httpx
import pytest
from PIL import Image

from swasthyoid.capture import cloud_ai, extraction, gemini, groq
from swasthyoid.tests.images import JPEG, PNG

SPEC = {"prescriber_name": "text", "medications": [{"name_as_written": "text", "dose_instruction": "text"}]}


def leaf(value, confidence=0.95):
    return {"value": value, "confidence": confidence}


def fake(content=None, status=200, seen=None, error=None):
    def handle(request):
        if seen is not None:
            seen.append(request)
        body = {"choices": [{"message": {"content": content}}]} if status == 200 else (error or {"error": {}})
        return httpx.Response(status, json=body)
    return httpx.Client(transport=httpx.MockTransport(handle))


def big_photo():
    out = io.BytesIO()
    Image.new("RGB", (4000, 3000), "white").save(out, "JPEG")
    return out.getvalue()


def test_no_key_means_no_provider(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    assert groq.provider() is None


def test_the_request_carries_the_pages_and_the_fields_and_the_key_only_in_a_header(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic-test-key")
    seen = []
    answer = {"prescriber_name": leaf("Dr. SYNTH"), "medications": [{"name_as_written": leaf("SYNTH-DRUG"),
                                                                     "dose_instruction": leaf("1+0+1", 0.9)}]}
    ai = groq.provider(client=fake(json.dumps(answer), seen=seen), schemas={"prescription": SPEC})
    got = ai([JPEG, PNG, big_photo(), JPEG], "prescription", ["medications", "prescriber_name"])
    assert got == {"prescriber_name": leaf("Dr. SYNTH"), "medications": answer["medications"]}
    (request,) = seen
    assert str(request.url) == "https://api.groq.com/openai/v1/chat/completions"
    assert "synthetic-test-key" not in str(request.url)
    assert request.headers["authorization"] == "Bearer synthetic-test-key"
    body = json.loads(request.content)
    assert body["model"] == "qwen/qwen3.8-27b" and body["response_format"] == {"type": "json_object"}
    parts = body["messages"][0]["content"]
    text = "".join(p["text"] for p in parts if p["type"] == "text")
    assert "dose_instruction" in text and "prescriber_name" in text  # the fields to fill are spelled out
    urls = [p["image_url"]["url"] for p in parts if p["type"] == "image_url"]
    assert len(urls) == groq.MAX_IMAGES == 3  # the model takes at most 3 images
    pages = [Image.open(io.BytesIO(base64.b64decode(u.split(",", 1)[1]))) for u in urls]
    assert all(u.startswith("data:image/jpeg;base64,") for u in urls)
    assert max(pages[2].size) == groq.MAX_SIDE  # a big photo is scaled down before it is sent


def test_an_answer_wrapped_in_other_text_is_still_read(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    content = "<think>looking</think>\n```json\n" + json.dumps({"prescriber_name": leaf("Dr. SYNTH")}) + "\n```"
    ai = groq.provider(client=fake(content), schemas={"prescription": SPEC})
    assert ai([JPEG], "prescription", ["prescriber_name"]) == {"prescriber_name": leaf("Dr. SYNTH")}


@pytest.mark.parametrize("status, content", [(429, None), (200, "no json here"), (200, "[1, 2]")])
def test_a_refusal_or_a_strange_answer_raises_so_the_fields_stay_for_the_patient(monkeypatch, status, content):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    ai = groq.provider(client=fake(content, status=status), schemas={"prescription": SPEC})
    with pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])


def test_a_refusal_logs_groqs_reason_but_never_the_key(monkeypatch, caplog):
    monkeypatch.setenv("GROQ_API_KEY", "synthetic-secret-key")
    error = {"error": {"message": "Invalid API Key synthetic-secret-key", "type": "invalid_request_error",
                       "code": "invalid_api_key"}}
    ai = groq.provider(client=fake(status=401, error=error), schemas={"prescription": SPEC})
    with caplog.at_level("WARNING", logger="swasthyoid.capture.groq"), pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])
    assert "status=401" in caplog.text and "invalid_api_key" in caplog.text and "Invalid API Key" in caplog.text
    assert "synthetic-secret-key" not in caplog.text


def test_groq_is_used_when_its_key_is_set_else_gemini_else_none(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert cloud_ai.provider() is None and cloud_ai.available() is False
    monkeypatch.setenv("GEMINI_API_KEY", "g")
    assert cloud_ai.provider().__module__ == "swasthyoid.capture.gemini" and cloud_ai.available() is True
    monkeypatch.setenv("GROQ_API_KEY", "q")  # both set: Groq, since the Gemini free tier can refuse a whole project
    assert cloud_ai.provider().__module__ == "swasthyoid.capture.groq"


# ---- OpenRouter: the same OpenAI-style request, another address, key and model

def test_openrouter_sends_the_same_request_to_its_own_address_with_its_own_key(monkeypatch):
    from swasthyoid.capture import openrouter
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert openrouter.provider() is None
    monkeypatch.setenv("OPENROUTER_API_KEY", "synthetic-router-key")
    seen = []
    ai = openrouter.provider(client=fake(json.dumps({"prescriber_name": leaf("Dr. SYNTH")}), seen=seen),
                             schemas={"prescription": SPEC})
    assert ai([JPEG], "prescription", ["prescriber_name"]) == {"prescriber_name": leaf("Dr. SYNTH")}
    (request,) = seen
    assert str(request.url) == "https://openrouter.ai/api/v1/chat/completions"
    assert request.headers["authorization"] == "Bearer synthetic-router-key"
    body = json.loads(request.content)
    assert body["model"] == "google/gemma-4-31b-it:free" and body["response_format"] == {"type": "json_object"}


def test_an_openrouter_refusal_is_logged_under_its_own_name_without_the_key(monkeypatch, caplog):
    from swasthyoid.capture import openrouter
    monkeypatch.setenv("OPENROUTER_API_KEY", "synthetic-router-key")
    error = {"error": {"code": 429, "message": "Rate limit exceeded: free-models-per-day synthetic-router-key"}}
    ai = openrouter.provider(client=fake(status=429, error=error), schemas={"prescription": SPEC})
    with caplog.at_level("WARNING"), pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])
    assert "openrouter refused: status=429" in caplog.text and "free-models-per-day" in caplog.text
    assert "synthetic-router-key" not in caplog.text


def test_openrouter_is_picked_first_then_groq_then_gemini(monkeypatch):
    for name in ("OPENROUTER_API_KEY", "GROQ_API_KEY", "GEMINI_API_KEY"):
        monkeypatch.setenv(name, "k")
    assert cloud_ai.name() == "openrouter" and cloud_ai.available()
    monkeypatch.delenv("OPENROUTER_API_KEY")
    assert cloud_ai.name() == "groq"


def test_openrouter_names_only_free_fallback_models_so_a_busy_one_is_skipped(monkeypatch):
    from swasthyoid.capture import openrouter
    monkeypatch.setenv("OPENROUTER_API_KEY", "k")
    monkeypatch.setenv("OPENROUTER_MODEL", "google/gemma-4-26b-a4b-it:free")
    seen = []
    ai = openrouter.provider(client=fake(json.dumps({}), seen=seen), schemas={"prescription": SPEC})
    ai([JPEG], "prescription", ["prescriber_name"])
    body = json.loads(seen[0].content)
    assert body["model"] == body["models"][0] == "google/gemma-4-26b-a4b-it:free"
    assert len(body["models"]) == len(set(body["models"])) >= 3  # the chosen one first, no repeats
    assert all(m.endswith(":free") for m in body["models"])  # a fallback must never be a paid model


def test_groq_sends_no_fallback_list(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    seen = []
    groq.provider(client=fake(json.dumps({}), seen=seen), schemas={"prescription": SPEC})([JPEG], "prescription", [])
    assert "models" not in json.loads(seen[0].content)


def test_the_upstream_detail_of_a_refusal_is_logged(monkeypatch, caplog):
    from swasthyoid.capture import openrouter
    monkeypatch.setenv("OPENROUTER_API_KEY", "k-synthetic")
    error = {"error": {"code": 429, "message": "Provider returned error",
                       "metadata": {"error_type": "rate_limit_exceeded", "provider_name": "SynthCloud",
                                    "raw": "gemma is temporarily rate-limited upstream"}}}
    ai = openrouter.provider(client=fake(status=429, error=error), schemas={"prescription": SPEC})
    with caplog.at_level("WARNING"), pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])
    assert "rate_limit_exceeded" in caplog.text and "SynthCloud" in caplog.text and "temporarily rate-limited" in caplog.text


@pytest.mark.parametrize("body, code", [
    ({"choices": [{"message": {"content": None}, "finish_reason": "stop"}]}, "empty_answer"),
    ({"choices": [{"message": {"content": " "}, "finish_reason": "stop"}]}, "empty_answer"),
    ({"choices": [{"message": {"content": None}, "finish_reason": "length"}]}, "cut_off_answer"),
    ({"choices": [{"message": {"content": '{"a": "SYNTH-PAGE'}, "finish_reason": "length"}]}, "cut_off_answer"),
    ({"choices": [{"message": {"content": '{"a": {"b": "SYNTH-PAGE"}'}, "finish_reason": "stop"}]}, "broken_json"),
    ({"choices": [{"message": {"content": "SYNTH-PAGE"}, "finish_reason": "stop"}]}, "broken_json"),
    ({"error": {"code": 502, "message": "upstream failed"}}, "provider_error"),  # OpenRouter can fail inside a 200
    ({"choices": [{"message": {"content": "{"}, "finish_reason": "error"}]}, "provider_error"),
    ({"choices": []}, "unreadable_answer"),
    ([], "unreadable_answer"),
])
def test_an_unusable_answer_says_why_but_never_what_the_page_said(monkeypatch, caplog, body, code):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body)))
    with caplog.at_level("INFO"), pytest.raises(gemini.ProviderError) as e:
        groq.provider(client=client, schemas={"prescription": SPEC}).read([JPEG], "prompt")
    assert e.value.args == (code,)
    assert "SYNTH-PAGE" not in caplog.text


def test_a_complete_answer_is_used_even_if_the_model_then_ran_out_of_room(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "k")
    body = {"choices": [{"message": {"content": '{"items": []}'}, "finish_reason": "length"}]}
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, json=body)))
    assert groq.provider(client=client, schemas={}).read([JPEG], "prompt")[0] == {"items": []}


def test_a_reply_kept_alive_with_blanks_is_given_up_at_the_total_limit(monkeypatch):
    """Found 2026-12-18: a free model ran for many minutes. httpx's timeout is per read, so each blank sent while waiting
    starts it again, and the reply could outlast the extraction lease."""
    monkeypatch.setenv("GROQ_API_KEY", "k")
    clock = iter(range(0, 100000, 60))
    monkeypatch.setattr(groq.time, "monotonic", lambda: next(clock))  # a minute passes between any two looks
    sent = []
    def blanks():
        for _ in range(50):
            sent.append(1)
            yield b" "
        yield b'{"choices": [{"message": {"content": "{}"}}]}'
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(200, content=blanks())))
    with pytest.raises(gemini.ProviderError) as e:
        groq.provider(client=client, schemas={}).read([JPEG], "prompt")
    assert e.value.args == ("too_slow",) and len(sent) < 10
    assert groq.TOTAL_TIMEOUT < extraction.LEASE.total_seconds()
