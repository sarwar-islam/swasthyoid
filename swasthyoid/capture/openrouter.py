"""OpenRouter as the cloud-AI provider for extraction (owner decision 2026-12-16, DECISIONS.md Q5): a free `:free` model
over the same OpenAI-style request as Groq (groq.chat_provider), with the same contract and the same checks.

Off unless OPENROUTER_API_KEY is set; OPENROUTER_MODEL picks the model (default google/gemma-4-31b-it:free; the free list
changes, see https://openrouter.ai/models). Free models' providers may log what is sent: synthetic documents only.
"""
import os

from swasthyoid.capture.groq import chat_provider

URL = "https://openrouter.ai/api/v1/chat/completions"
# Free models that read images, from OpenRouter's model list on 2026-12-17. A free model is often busy (429), so the request
# names them all and OpenRouter moves to the next. Only :free models here: a fallback is billed at its own price.
FREE_VISION_MODELS = ("google/gemma-4-31b-it:free", "google/gemma-4-26b-a4b-it:free", "nvidia/nemotron-3.5-super-vl:free")

# Free models that answer a typed question (swasthyoid/ask.py), from the same list and its public uptime on 2026-12-26. Which of
# them answers best in Bangla: devtools/chat_eval.py, run with the key.
FREE_TEXT_MODELS = ("z-ai/glm-5.3:free", "google/gemma-4-31b-it:free", "prime-intellect/intellect-4:free")


def provider(*, client=None, schemas=None):
    return chat_provider("openrouter", URL, "OPENROUTER_API_KEY", "OPENROUTER_MODEL", FREE_VISION_MODELS[0],
                         fallbacks=FREE_VISION_MODELS, client=client, schemas=schemas)


def chat(model, *, client=None):
    """Exactly this model for a typed question: no photo goes out, so models that read none may answer."""
    return chat_provider("openrouter", URL, "OPENROUTER_API_KEY", None, model, extra={"reasoning": {"effort": "low"}}, client=client)


def chats(*, client=None):
    """The free text models, each to be asked by itself, OPENROUTER_CHAT_MODEL first. Not one request that names them all: on
    2027-01-01 such a request came back with the first model's 429 and no sign that the others had been asked."""
    first = os.environ.get("OPENROUTER_CHAT_MODEL", "").strip()
    models = dict.fromkeys(m for m in (first, *FREE_TEXT_MODELS) if m)
    return [ai for m in models if (ai := chat(m, client=client)) is not None]


def single(model, *, reasoning=True, client=None):
    """Exactly this model, with no fallback and no OPENROUTER_MODEL: for comparing models (tests/evaluation/reading_eval.py).
    reasoning=False asks the model not to think before it answers; True leaves the model's own default."""
    return chat_provider("openrouter", URL, "OPENROUTER_API_KEY", None, model,
                         extra=None if reasoning else {"reasoning": {"enabled": False}}, client=client)
