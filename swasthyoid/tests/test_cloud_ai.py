"""The chain of cloud-AI providers (capture/cloud_ai.py): order, moving on, waiting, resting, and what is counted. Fake
providers and a fake HTTP server; nothing leaves the machine."""
import json

import httpx
import pytest

from swasthyoid.capture import cloud_ai, cloudflare, openrouter
from swasthyoid.capture.gemini import ProviderError
from swasthyoid.capture.reading import ReadingInvalid
from swasthyoid.tests.images import JPEG

KEYS = ("GEMINI_API_KEY", "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "GROQ_API_KEY", "OPENROUTER_API_KEY",
        "CLOUD_AI_ORDER", "CLOUDFLARE_MODEL", "OPENROUTER_CHAT_MODEL")


@pytest.fixture
def waits(monkeypatch):
    for name in KEYS:
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(cloud_ai, "_resting", {})
    slept = []
    monkeypatch.setattr(cloud_ai.time, "sleep", slept.append)
    return slept


def all_keys(monkeypatch):
    for name in ("GEMINI_API_KEY", "CLOUDFLARE_API_TOKEN", "GROQ_API_KEY", "OPENROUTER_API_KEY"):
        monkeypatch.setenv(name, "synthetic-key")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "0" * 32)


def providers(monkeypatch, **answers):
    """Fake providers named as the real ones; each answers its list in turn: an exception is raised, a dict is the answer."""
    asked = []

    def make(name, turns):
        def ai(*_):
            raise AssertionError("the field step is not used here")

        def read(pages, prompt, limit):
            asked.append((name, pages, limit))
            turn = turns.pop(0)
            if isinstance(turn, Exception):
                raise turn
            return turn, f"{name}-model"
        ai.read, ai.model = read, f"{name}-model"
        return lambda: ai
    monkeypatch.setattr(cloud_ai, "PROVIDERS", {name: make(name, list(turns)) for name, turns in answers.items()})
    return asked


def usable(raw):
    if "lines" not in raw:
        raise ReadingInvalid("no_lines")
    return raw


def test_every_provider_with_a_key_is_used_in_the_chosen_order(waits, monkeypatch):
    assert cloud_ai.reader() is None and cloud_ai.available() is False
    all_keys(monkeypatch)
    assert [n for n, _ in cloud_ai.configured()] == ["gemini", "cloudflare", "groq", "openrouter"]
    monkeypatch.setenv("CLOUD_AI_ORDER", "groq, gemini, nobody")
    assert [n for n, _ in cloud_ai.configured()] == ["groq", "gemini"] and cloud_ai.name() == "groq"
    monkeypatch.delenv("GROQ_API_KEY")
    assert cloud_ai.name() == "gemini"


@pytest.mark.parametrize("failure", [ProviderError("status_429"), ProviderError("status_401"), ProviderError("too_slow"),
                                     ProviderError("ReadTimeout"), ProviderError("broken_json"), RuntimeError("page text")])
def test_a_failed_provider_hands_the_same_original_photos_to_the_next_at_once(waits, monkeypatch, failure):
    asked = providers(monkeypatch, gemini=[failure], cloudflare=[{"lines": 1}])
    reader = cloud_ai.reader()
    assert reader["read"]([JPEG], "prompt", usable) == ({"lines": 1}, "cloudflare-model", "cloudflare")
    assert [(name, pages) for name, pages, _ in asked] == [("gemini", [JPEG]), ("cloudflare", [JPEG])] and waits == []
    first, second = reader["calls"]
    assert second["outcome"] == "ok" and first["outcome"] == (failure.args[0] if isinstance(failure, ProviderError) else "RuntimeError")


@pytest.mark.parametrize("code", ["status_500", "status_502", "status_503", "status_504", "ConnectError"])
def test_a_broken_server_is_tried_again_with_growing_waits_and_then_left(waits, monkeypatch, code):
    asked = providers(monkeypatch, gemini=[ProviderError(code)] * 3, groq=[{"lines": 1}])
    assert cloud_ai.reader()["read"]([JPEG], "prompt", usable)[2] == "groq"
    assert [name for name, *_ in asked] == ["gemini"] * 3 + ["groq"] and waits == [1.0, 2.0]


def test_each_provider_is_named_before_its_first_request_and_nothing_leaves_when_that_fails(waits, monkeypatch):
    asked = providers(monkeypatch, gemini=[ProviderError("status_503")] * 3, groq=[{"lines": 1}])
    told = []
    cloud_ai.reader()["read"]([JPEG], "prompt", usable, lambda name: told.append((name, len(asked))))
    assert told == [("gemini", 0), ("groq", 3)]  # once each, before its requests

    def broken(name):
        raise RuntimeError("the audit entry could not be written")
    asked = providers(monkeypatch, gemini=[{"lines": 1}])
    cloud_ai._resting.clear()
    with pytest.raises(RuntimeError):
        cloud_ai.reader()["read"]([JPEG], "prompt", usable, broken)
    assert asked == []


def test_an_answer_that_is_not_usable_also_moves_on(waits, monkeypatch):
    providers(monkeypatch, gemini=[{"chat": "sorry"}], groq=[{"lines": 1}])
    reader = cloud_ai.reader()
    assert reader["read"]([JPEG], "prompt", usable)[2] == "groq" and reader["calls"][0]["outcome"] == "no_lines"


def test_a_refused_key_is_not_asked_again_for_an_hour_and_a_rate_limit_for_a_minute(waits, monkeypatch):
    asked = providers(monkeypatch, gemini=[ProviderError("status_403"), {"lines": 9}], groq=[ProviderError("status_429"), {"lines": 1}])
    now = [1000.0]
    monkeypatch.setattr(cloud_ai.time, "monotonic", lambda: now[0])
    read = cloud_ai.reader()["read"]
    with pytest.raises(ProviderError) as last:
        read([JPEG], "prompt", usable)
    assert last.value.args == ("status_429",)
    with pytest.raises(ProviderError) as resting:
        read([JPEG], "prompt", usable)
    assert resting.value.args == ("all_resting",) and len(asked) == 2
    now[0] += 61
    assert read([JPEG], "prompt", usable)[2] == "groq"
    now[0] += 3600
    assert read([JPEG], "prompt", usable)[2] == "gemini"


def test_the_whole_chain_stays_inside_one_lease(waits, monkeypatch):
    now = [0.0]
    monkeypatch.setattr(cloud_ai.time, "monotonic", lambda: now[0])
    asked = providers(monkeypatch, gemini=[], cloudflare=[], groq=[], openrouter=[])

    def slow(limit_of):
        def read(pages, prompt, limit):
            asked.append(limit)
            now[0] += limit
            raise ProviderError("too_slow")
        return read
    for make in cloud_ai.PROVIDERS.values():
        make().read = slow(None)
    with pytest.raises(ProviderError):
        cloud_ai.reader()["read"]([JPEG], "prompt", usable)
    assert asked == [100.0, 100.0, 40.0] and now[0] <= cloud_ai.CHAIN_SECONDS


def test_cloudflare_needs_both_settings_and_sends_the_photo_with_the_token_only_in_the_header(waits, monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "synthetic-token")
    assert cloudflare.provider() is None
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "../../other")
    assert cloudflare.provider() is None  # it becomes part of the address
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "ab" * 16)
    seen = []

    def handle(request):
        seen.append(request)
        return httpx.Response(200, json={"model": "m", "choices": [{"message": {"content": 'Here: {"pages": []}'}}]})
    ai = cloudflare.provider(client=httpx.Client(transport=httpx.MockTransport(handle)))
    assert ai.read([JPEG], "copy the text") == ({"pages": []}, "m")
    (request,) = seen
    assert str(request.url) == f"https://api.cloudflare.com/client/v4/accounts/{'ab' * 16}/ai/v1/chat/completions"
    assert request.headers["authorization"] == "Bearer synthetic-token" and b"synthetic-token" not in request.content
    body = json.loads(request.content)
    assert body["model"] == "@cf/qwen/qwen3.8-27b" and "response_format" not in body
    assert body["messages"][0]["content"][1]["image_url"]["url"].startswith("data:image/jpeg;base64,")


def test_a_question_goes_to_each_text_model_in_turn_and_rests_apart_from_the_papers(waits, monkeypatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "synthetic-key")
    second, third, first = openrouter.FREE_TEXT_MODELS
    monkeypatch.setenv("OPENROUTER_CHAT_MODEL", first)
    seen, busy = [], {first}

    def handle(request):
        seen.append(json.loads(request.content))
        model = seen[-1]["model"]
        return httpx.Response(429 if model in busy else 200, json={"model": model, "choices": [{"message": {"content": '{"kind": "none"}'}}]})
    client = httpx.Client(transport=httpx.MockTransport(handle))
    monkeypatch.setattr(cloud_ai, "CHAT_PROVIDERS", {"openrouter": lambda: openrouter.chats(client=client)})
    told, asker = [], cloud_ai.asker()
    assert asker["ask"]("SYNTH question", dict, told.append)[:2] == ({"kind": "none"}, second)  # the first is busy: the next, at once
    assert [s["model"] for s in seen] == [first, second] and told == ["openrouter"] * 2 and waits == []
    assert not any("models" in s for s in seen) and all(m.endswith(":free") for m in openrouter.FREE_TEXT_MODELS)
    assert [p["type"] for p in seen[0]["messages"][0]["content"]] == ["text"]
    busy.add(second)
    assert asker["ask"]("SYNTH question", dict)[1] == third and [s["model"] for s in seen[2:]] == [second, third]  # only the busy one rests
    busy.add(third)
    with pytest.raises(ProviderError) as e:
        asker["ask"]("SYNTH question", dict)
    assert e.value.args == ("status_429",) and len(seen) == 5
    with pytest.raises(ProviderError) as e:  # all resting, so none is asked again
        asker["ask"]("SYNTH question", dict)
    assert e.value.args == ("all_resting",) and len(seen) == 5
    providers(monkeypatch, openrouter=[{"lines": []}])
    assert cloud_ai.reader()["read"]([JPEG], "prompt", usable)[2] == "openrouter"  # a paper is still read
    monkeypatch.delenv("OPENROUTER_API_KEY")
    assert openrouter.chats(client=client) == [] and cloud_ai.asker() is None
