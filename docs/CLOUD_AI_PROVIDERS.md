# What the cloud AI services do with what they get

Checked on 2026-12-27, by reading each provider's own pages, for the **free** use this project makes of them. "Not stated" means the page
does not say it: treat it as unknown, never as "no". Check again before any change of provider, and before real patient data (which needs a
paid plan or a contract, and a lawyer).

| Provider (key) | Used to train or improve its AI? | How long it is kept | Read by people? | Source |
|---|---|---|---|---|
| Google Gemini API, unpaid (`GEMINI_API_KEY`) | **Yes**: content and answers, images too, to improve Google's products and machine learning. In the EEA, Switzerland and the UK the paid rules apply | 55 days, to watch for abuse | **Yes**, reviewers may read it; Google says it is first cut off from the account and key | [terms](https://ai.google.dev/gemini-api/terms) (effective 2026-03-23), [usage policies](https://ai.google.dev/gemini-api/docs/usage-policies) (no date) |
| Cloudflare Workers AI (`CLOUDFLARE_API_TOKEN`) | No, images included | Not kept after the answer; time, size and counts are | Not stated | [data usage](https://developers.cloudflare.com/workers-ai/platform/data-usage/) (changed 2026-10-16) |
| Groq (`GROQ_API_KEY`) | Not stated on the pages read; a separate services agreement applies, **not read: unknown** | Not kept by default; up to 30 days for faults or abuse. "Zero Data Retention" can be turned on in the account | Not stated | [your data](https://console.groq.com/docs/your-data) (no date), [privacy policy](https://groq.com/privacy-policy) (effective 2025-11-12) |
| OpenRouter, `:free` models (`OPENROUTER_API_KEY`) | OpenRouter: no. **The company behind the model: may, and which one does is not stated for the free models: unknown** | OpenRouter does not keep pictures beyond passing them on, except for abuse, security, billing or legal reasons. The company behind the model: unknown | Not stated | [logging](https://openrouter.ai/docs/guides/privacy/logging) (no date), [privacy policy](https://openrouter.ai/privacy) (updated 2026-12-02) |

Two things in Google's terms matter for this project: they ask you **not to send sensitive, confidential or personal information** to the unpaid
service, and they do not allow its use in clinical practice. So Gemini's free service may be used here with made-up documents only.

## What the app sends

- Nothing, until the patient turns the choice on (Consent page). Photos and questions are two separate choices, both off at first. The server
  checks the choice again right before sending (`capture/extraction.py`, `api/ask.py`).
- **Photos:** only the pages of the one document being read, as copies without metadata (EXIF, the place it was taken). The words beside them are
  fixed instructions: never the name, phone or Health ID.
- **Covering:** when this server's own OCR has found a line that holds only the patient's name, their own number or their Health ID, that line is painted
  over on the copy (`capture/masking.py`). It works for prescriptions read by Orus, and only for a line with nothing else on it. **A page that goes out is
  not anonymous:** handwriting, a doctor's name, a stamp or an identifier beside other words stays visible.
- **Questions:** the question and the facts listed in `swasthyoid/ask.py` (`SENT`); names of doctors and clinics are left out.
- **What the patient sees:** the access history names the service, the time and the document. The entry is written before anything leaves; if it cannot be
  written, nothing is sent.
