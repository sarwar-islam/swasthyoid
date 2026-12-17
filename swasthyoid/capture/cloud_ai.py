"""Which cloud-AI provider the extraction step uses: the first whose key is set, in this order: OpenRouter
(OPENROUTER_API_KEY), Groq (GROQ_API_KEY), Gemini (GEMINI_API_KEY). Gemini is last because its free tier can refuse a
whole project (DECISIONS.md Q5)."""
from swasthyoid.capture import gemini, groq, openrouter

PROVIDERS = (("openrouter", openrouter.provider), ("groq", groq.provider), ("gemini", gemini.provider))


def _first():
    for name, make in PROVIDERS:
        if (ai := make()) is not None:
            return name, ai
    return None, None


def name():
    return _first()[0]


def provider():
    return _first()[1]


def available():
    return provider() is not None


def reader():
    """The whole-document reader of the first configured provider: {"name", "model", "read"}, or None."""
    name_, ai = _first()
    return None if ai is None else {"name": name_, "model": ai.model, "read": ai.read}
