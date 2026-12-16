"""Which cloud-AI provider the extraction step uses: Groq when GROQ_API_KEY is set, else Gemini when GEMINI_API_KEY is
set, else none. Groq wins when both are set, because the Gemini free tier can refuse a whole project (DECISIONS.md Q5)."""
from swasthyoid.capture import gemini, groq


def provider():
    return groq.provider() or gemini.provider()


def available():
    return provider() is not None
