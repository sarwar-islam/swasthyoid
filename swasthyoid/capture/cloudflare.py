"""Cloudflare Workers AI as a cloud-AI provider for extraction (DECISIONS Q5b): 10,000 free neurons a day, no card, and
Cloudflare does not train on what is sent. The same OpenAI-style request, contract and checks as Groq (groq.chat_provider).

Off unless both CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are set; CLOUDFLARE_MODEL picks the model. JSON mode is not
sent: the model is not on Cloudflare's list for it, and the answer's JSON object is found in the text anyway. Written from the
public documentation (2026-12-24) and tested against a fake server only: no account was available. Synthetic documents only.
"""
import os
import re

from swasthyoid.capture.groq import chat_provider

URL = "https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions"
_ACCOUNT = re.compile(r"[0-9a-fA-F]{32}")


def provider(*, client=None, schemas=None):
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
    if not _ACCOUNT.fullmatch(account):  # it becomes part of the address
        return None
    return chat_provider("cloudflare", URL.format(account=account), "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_MODEL",
                         "@cf/qwen/qwen3.8-27b", client=client, schemas=schemas,
                         extra={"response_format": None, "reasoning_effort": "low", "max_completion_tokens": 8192})
