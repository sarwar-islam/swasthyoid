---
title: Swasthyoid Api
emoji: 🏃
colorFrom: green
colorTo: pink
sdk: gradio
sdk_version: 6.32.0
python_version: '3.12'
app_file: app.py
pinned: false
short_description: 'this is a ocr model '
---

SwasthyoID demo backend: API, database and workers, with Orus-OCR 0.1 (Bangla and English; built on
Indra OCR) reading uploaded prescriptions and PaddleOCR (English) reading the other documents.
**Synthetic data only. Not for real patients.** The web app runs on Vercel and proxies `/api` here.
Sign-in codes appear in this Space's logs (there is no SMS gateway). Data resets when the Space restarts.
