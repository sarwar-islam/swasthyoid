"""OpenRouter as the cloud-AI provider for extraction (owner decision 2026-12-16, DECISIONS.md Q5): a free `:free` model
over the same OpenAI-style request as Groq (groq.chat_provider), with the same contract and the same checks.

Off unless OPENROUTER_API_KEY is set; OPENROUTER_MODEL picks the model (default google/gemma-4-31b-it:free; the free list
changes, see https://openrouter.ai/models). Free models' providers may log what is sent: synthetic documents only.
"""
from swasthyoid.capture.groq import chat_provider

URL = "https://openrouter.ai/api/v1/chat/completions"


def provider(*, client=None, schemas=None):
    return chat_provider("openrouter", URL, "OPENROUTER_API_KEY", "OPENROUTER_MODEL", "google/gemma-4-31b-it:free",
                         client=client, schemas=schemas)
