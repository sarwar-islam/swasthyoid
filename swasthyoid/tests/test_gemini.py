"""The Gemini provider for the cloud-AI step, against a fake HTTP server. Synthetic only; nothing leaves the machine."""
import base64
import json

import httpx
import pytest

from swasthyoid.capture import gemini
from swasthyoid.tests.images import JPEG, PNG

SPEC = {"prescriber_name": "text", "medications": [{"name_as_written": "text", "dose_instruction": "text"}]}


def leaf(value, confidence=0.95):
    return {"value": value, "confidence": confidence}


def fake(answer=None, status=200, seen=None):
    def handle(request):
        if seen is not None:
            seen.append(request)
        body = {"candidates": [{"content": {"parts": [{"text": json.dumps(answer)}]}}]} if status == 200 else {"error": {}}
        return httpx.Response(status, json=body)
    return httpx.Client(transport=httpx.MockTransport(handle))


def test_no_key_means_no_provider(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert gemini.provider() is None


def test_the_request_carries_the_pages_and_a_schema_and_the_key_only_in_a_header(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-test-key")
    seen = []
    answer = {"prescriber_name": leaf("Dr. SYNTH"), "medications": [{"name_as_written": leaf("SYNTH-DRUG"),
                                                                     "dose_instruction": leaf("1+0+1", 0.9)}]}
    ai = gemini.provider(client=fake(answer, seen=seen), schemas={"prescription": SPEC})
    got = ai([JPEG, PNG], "prescription", ["medications", "prescriber_name"])
    assert got == {"prescriber_name": leaf("Dr. SYNTH"), "medications": answer["medications"]}
    (request,) = seen
    assert request.url.path.endswith("/models/gemini-2.5-flash:generateContent")
    assert "synthetic-test-key" not in str(request.url) and request.headers["x-goog-api-key"] == "synthetic-test-key"
    body = json.loads(request.content)
    images = [p["inline_data"] for p in body["contents"][0]["parts"] if "inline_data" in p]
    assert [(i["mime_type"], base64.b64decode(i["data"])) for i in images] == [("image/jpeg", JPEG), ("image/png", PNG)]
    schema = body["generationConfig"]["responseSchema"]
    assert set(schema["properties"]) == {"prescriber_name", "medications"}
    assert body["generationConfig"]["responseMimeType"] == "application/json"


def test_only_the_asked_paths_come_back(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    answer = {"prescriber_name": leaf("Dr. SYNTH"), "medications": [{"name_as_written": leaf("A"), "dose_instruction": leaf("1+1+1")}]}
    ai = gemini.provider(client=fake(answer), schemas={"prescription": SPEC})
    assert ai([JPEG], "prescription", ["medications[0].dose_instruction"]) == {"medications[0].dose_instruction": leaf("1+1+1")}


@pytest.mark.parametrize("status, answer", [(429, None), (200, "not an object")])
def test_a_refusal_or_a_strange_answer_raises_so_the_fields_stay_for_the_patient(monkeypatch, status, answer):
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    ai = gemini.provider(client=fake(answer, status=status), schemas={"prescription": SPEC})
    with pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])


def test_the_runner_sends_to_gemini_only_with_a_key_and_reuses_the_review_threshold(monkeypatch):
    from swasthyoid.capture import extraction
    from swasthyoid.workers import extract
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    assert extract.cloud_ai_options() == {}
    monkeypatch.setenv("GEMINI_API_KEY", "k")
    options = extract.cloud_ai_options()
    assert callable(options["ai"]) and options["ai_threshold"] == extraction.CONFIDENCE_THRESHOLD
    assert callable(options["reader"]["read"]) and options["reader"]["name"] == "gemini"


def test_a_refusal_logs_googles_reason_but_never_the_key(monkeypatch, caplog):
    monkeypatch.setenv("GEMINI_API_KEY", "synthetic-secret-key")
    error = {"error": {"code": 403, "status": "PERMISSION_DENIED",
                       "message": "Generative Language API has not been used in project 123 (key synthetic-secret-key)",
                       "details": [{"reason": "SERVICE_DISABLED"}]}}
    client = httpx.Client(transport=httpx.MockTransport(lambda request: httpx.Response(403, json=error)))
    ai = gemini.provider(client=client, schemas={"prescription": SPEC})
    with caplog.at_level("WARNING", logger="swasthyoid.capture.gemini"), pytest.raises(gemini.ProviderError):
        ai([JPEG], "prescription", ["prescriber_name"])
    logged = caplog.text
    assert "status=403" in logged and "PERMISSION_DENIED" in logged and "SERVICE_DISABLED" in logged
    assert "has not been used in project 123" in logged
    assert "synthetic-secret-key" not in logged
