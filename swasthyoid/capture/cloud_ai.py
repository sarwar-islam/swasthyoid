"""Which cloud-AI providers the extraction step uses, and in what order (DECISIONS Q5b): every one whose key is set, by
default Gemini, Cloudflare Workers AI, Groq, OpenRouter. CLOUD_AI_ORDER changes the order ("groq,gemini"); a provider left out
of it is off. When one fails the next is asked, with the same original photos.

What a failure means: a busy or broken server (500, 502, 503, 504, no connection) is tried again twice, one and two seconds
later; a rate limit rests the provider for a minute; a refused key, model or project (400, 401, 403, 404) rests it for an hour,
so it is not asked again and again; a slow or unusable answer goes straight to the next. The whole chain fits in one
extraction lease. Every call is counted (cloud_ai_calls) by provider, model, outcome code and time, never with content.
"""
import logging
import os
import time

from swasthyoid.capture import cloudflare, gemini, groq, openrouter
from swasthyoid.capture.gemini import ProviderError
from swasthyoid.capture.reading import ReadingInvalid

log = logging.getLogger(__name__)

PROVIDERS = {"gemini": gemini.provider, "cloudflare": cloudflare.provider, "groq": groq.provider,
             "openrouter": openrouter.provider}
CHAT_PROVIDERS = {"openrouter": openrouter.chats}  # models of its own for a typed question, asked in turn; the others use the same one
CHAIN_SECONDS = 240.0     # all providers together; the extraction lease is 5 minutes
PROVIDER_SECONDS = 100.0  # one provider, while another is still waiting behind it
CHAT_SECONDS = (45.0, 20.0)  # the same two for a typed question (swasthyoid/ask.py): someone is waiting for it
LEAST_SECONDS = 10.0      # with less than this left, no further provider is asked
RETRY_AFTER = (1.0, 2.0)
_AGAIN = {"status_500", "status_502", "status_503", "status_504", "ConnectError", "ConnectTimeout", "RemoteProtocolError",
          "ReadError"}
REFUSED = {"status_400", "status_401", "status_403", "status_404"}
# shortcut: kept in this process, so two workers each learn it on their own; move to the database with more workers
_resting = {}  # (provider, model, for a question?) -> the monotonic time it may be asked again; a busy chat never stops a paper being read


def order():
    """The provider names in the order they are asked, with a key or without."""
    names = [n.strip().lower() for n in os.environ.get("CLOUD_AI_ORDER", "").split(",") if n.strip()]
    known = list(dict.fromkeys(n for n in names if n in PROVIDERS))
    if len(known) != len(names):
        log.warning("cloud_ai: code=order_has_unknown_or_repeated_names used=%s", ",".join(known) or "default")
    return known or list(PROVIDERS)


def configured(chat=False):
    """[(name, provider)] of the providers whose key is set, in order; for a question one name may come with several models. A key says
    nothing about whether the provider works."""
    made = [(n, CHAT_PROVIDERS[n]() if chat and n in CHAT_PROVIDERS else [PROVIDERS[n]()]) for n in order()]
    return [(n, ai) for n, ais in made for ai in ais if ai is not None]


def name():
    return next((n for n, _ in configured()), None)


def provider():
    return next((ai for _, ai in configured()), None)


def available():
    return provider() is not None


def _ask(name_, ai, pages, prompt, check, deadline, last, calls, chat=False):
    """One provider's checked answer and model, or the exception it ended with."""
    most = CHAT_SECONDS[1] if chat else PROVIDER_SECONDS
    for wait in (*RETRY_AFTER, None):
        left = deadline - time.monotonic()
        started, model, outcome = time.monotonic(), ai.model, "ok"
        try:
            answer, model = ai.read(pages, prompt, limit=left if last else min(most, left))
            return check(answer), model
        except Exception as e:  # only these two carry a fixed code; any other message could hold content
            outcome = str(e.args[0]) if isinstance(e, (ProviderError, ReadingInvalid)) and e.args else type(e).__name__
            if outcome not in _AGAIN or wait is None or deadline - time.monotonic() < LEAST_SECONDS + wait:
                rest = 3600 if outcome in REFUSED else 60 if outcome == "status_429" or outcome in _AGAIN else 0
                _resting[name_, ai.model, chat] = time.monotonic() + rest
                raise
        finally:
            ms = round((time.monotonic() - started) * 1000)
            calls.append({"provider": name_, "model": model or ai.model, "outcome": outcome, "ms": ms})
            log.info("cloud_ai: code=called provider=%s model=%s outcome=%s ms=%d", name_, model or ai.model, outcome, ms)
        time.sleep(wait)


def _read(chain, calls, pages, prompt, check, tell=None, chat=False):
    """tell(name) is called before the first request to each provider (for a question: to each model), so that its audit entry is
    written before anything leaves; when it fails, nothing is sent."""
    deadline, failure = time.monotonic() + (CHAT_SECONDS[0] if chat else CHAIN_SECONDS), ProviderError("all_resting")
    awake = [(n, ai) for n, ai in chain if _resting.get((n, ai.model, chat), 0) <= time.monotonic()]
    for i, (name_, ai) in enumerate(awake):
        if deadline - time.monotonic() < LEAST_SECONDS:
            break
        if tell is not None:
            tell(name_)
        try:
            answer, model = _ask(name_, ai, pages, prompt, check, deadline, i == len(awake) - 1, calls, chat)
            return answer, model, name_
        except Exception as e:
            failure = e
    raise failure


def reader():
    """The whole-document reader over every configured provider, or None: {"read", "calls"}. read(pages, prompt, check, tell) gives
    (check(answer), model, provider name) from the first provider whose answer passes check, which raises ReadingInvalid for
    an unusable one; when all fail it raises the last failure. calls collects one entry per request for the caller to store."""
    chain, calls = configured(), []
    return {"read": lambda pages, prompt, check, tell=None: _read(chain, calls, pages, prompt, check, tell), "calls": calls} if chain else None


def asker():
    """As reader(), for a typed question with no page: {"ask", "calls"}; ask(prompt, check, tell)."""
    chain, calls = configured(chat=True), []
    return {"ask": lambda prompt, check, tell=None: _read(chain, calls, [], prompt, check, tell, chat=True), "calls": calls} if chain else None


def record(conn, calls):
    """The cloud requests just made, for the administrator's status page: provider, model, outcome code and time only."""
    for call in calls:
        conn.execute("INSERT INTO cloud_ai_calls (provider, model, outcome, ms) VALUES (%s, %s, %s, %s)",
                     [call["provider"], call["model"], call["outcome"][:100], call["ms"]])
    calls.clear()
