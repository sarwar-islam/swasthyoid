# Deployment guide for the M2 extraction worker (owner decision Q4, 2026-11-14)

Approved: a **process supervisor** runs the worker, `EXTRACTION_POLL_SECONDS` is set by the operator, and **schema
migrations stay with the API**. Not decided (operator choices, not recorded decisions): the hosting provider, the
supervisor product, the interval value, a database `connect_timeout`, key rotation, and the alert mechanism (D13).
Nothing below has been run on a real server; the unit file is a template, untested.

**Production extraction is still blocked.** Interface version 0 is test-only, so outside test mode no OCR adapter is
available and the worker claims nothing (D18, 4B). The worker can be deployed and supervised now; it will idle.

## Processes

| Process | Command | Role |
|---|---|---|
| API | `uvicorn swasthyoid.api.main:app` | serves requests, **applies the schema at startup** (additive, idempotent) |
| Worker | `python -m swasthyoid.workers.extract` | claims due documents and extracts them; **never applies or alters the schema** |

Start the API first. The worker refuses to start (exit 1) if the tables or columns it needs are missing.

## Environment

| Variable | Used by | Notes |
|---|---|---|
| `DATABASE_URL` | both | a `postgresql://` URI or keyword string; no default |
| `DOCUMENT_STORE`, `DOCUMENT_KEY` | both | encrypted originals on disk; `DOCUMENT_KEY` is a Fernet key |
| `PII_KEY`, `HMAC_KEY`, `JWT_SECRET` | API | phone and name encryption, keyed hashes, tokens |
| `EXTRACTION_KEY` | both | **Fernet key for extracted text (D2).** The API refuses to start and the worker exits 2 without it |
| `EXTRACTION_POLL_SECONDS` | worker, loop mode | positive number of seconds; no default; not needed for `--once` |
| `OCR_ADAPTER`, `OCR_ADAPTERS_APPROVED` | worker | adapter reference and the approved-artifact list |
| `OCR_ADAPTER_PRESCRIPTION` | worker, optional | a second adapter that reads prescriptions only (DECISIONS Q5b); when it is unavailable `OCR_ADAPTER` reads them |
| `ORUS_PYTHON`, `ORUS_MODEL_DIR` | worker | needed by the Orus-OCR adapter (`docs/OCR_ORUS.md`); non-commercial use only |
| `GEMINI_API_KEY`, `CLOUDFLARE_API_TOKEN` with `CLOUDFLARE_ACCOUNT_ID`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | both, optional | the outside AI services for patients who opted in (Q5, Q5b): secrets of the host, never in Git. Any one is enough; without any, no page leaves the server |
| `CLOUD_AI_ORDER` | both, optional | the order they are asked in, for example `groq,gemini`; one left out is off. Default: gemini, cloudflare, groq, openrouter |
| `GEMINI_MODEL`, `CLOUDFLARE_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL` | both, optional | another model of that service |
| `OPENROUTER_CHAT_MODEL` | API, optional | the OpenRouter model asked first in the AI chat; the free ones stay behind it |
| `CHAT_EVAL` | the demo Space, optional | `1`: compare the free chat models once at start (about 30 of the day's requests) and write the counts to the log. Remove it afterwards |
| `DRUG_CATALOG_PATH`, `DRUG_CATALOG_SOURCE`, `DRUG_CATALOG_VERSION` | worker, optional | drug-name candidates (Phase 7B). Unset: off. Set: `DRUG_CATALOG_PATH` is an absolute `medicine.csv`, `DRUG_CATALOG_SOURCE` (the owner's statement of source and terms) is **required**, and a bad value makes the worker **exit 2**. Do not enable until the data's licence is settled (FRD Q1) |
| `APP_ENV`, `SWASTHYOID_TEST_MODE_CONFIRM` | both | test mode needs **both**; never set in production |

Generate a key: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`.
Keep every key outside the database and outside backups of it.

## Supervising the worker: exit codes

| Exit code | Meaning | Supervisor policy |
|---|---|---|
| 0 | a `--once` cycle finished, or a graceful stop after the first signal | do not restart unless it was not asked to stop |
| 1 | infrastructure failure (database unreachable or lost, schema missing) | restart after a delay; unlimited |
| 2 | invalid usage or configuration (missing `EXTRACTION_KEY`, bad `DATABASE_URL`, test mode misconfigured) | **do not restart**: it will fail the same way; alert a person |
| 3 | aborted by a second signal | restart; the interrupted attempt is recovered when its lease expires |

The first stop signal ends the loop before the next claim and lets the running attempt finish; a second signal exits
at once. Give the supervisor a stop timeout longer than one attempt (the hard timeout, 10 minutes by default).
A killed worker loses nothing: its claim expires and a later worker recovers the document, with one stored result per
version.

systemd template (untested):

```ini
[Service]
ExecStart=/opt/swasthyoid/venv/bin/python -m swasthyoid.workers.extract
EnvironmentFile=/etc/swasthyoid/worker.env        # root-only; holds the keys and EXTRACTION_POLL_SECONDS
Restart=on-failure
RestartSec=10
RestartPreventExitStatus=2
TimeoutStopSec=660
```

## Retry policy (owner decision 2026-11-14: lifetime budget of 5 OCR executions)

A document gets at most **5 actual OCR executions in its whole life** (`MAX_LIFETIME_ATTEMPTS`, stored in
`documents.extraction_lifetime_attempts`). Automatic retries, patient-triggered retries and recovery after a crash share that one
counter; asking for a retry, a claim and a failure before OCR starts are not counted, a crash or timeout during OCR is. Each run (the
first, and each patient retry) may make up to 3 automatic executions, with 1 then 2 minutes of waiting between them, always limited by
what remains of the 5. Failures that retrying cannot fix are not retried (the patient is told to enter the document by hand). After the
5th execution the document ends in `extraction_failed` and the retry endpoint answers 409 `retry_limit_reached`; manual entry always
works. **Apply the schema (it adds one column) before starting a worker that has this change;** the worker never migrates and refuses to
run (exit 1, `schema_unavailable`) if the column is missing. Operators can expect at most 5 OCR runs for one stubbornly failing document
(previously up to 18; see `docs/DECISIONS.md`, "Worker reliability fix").

## What operators can see

One line per cycle on stderr, counts only: `runner: code=cycle_done attempts=N due=N in_flight=N lease_expired=N failed=N`.
A growing `due` with no `attempts` means the worker is down or no adapter is available. No document text, key,
connection string or exception message is ever written.

## Extracted text at rest (D2)

- `extractions.fields` is stored sealed with `EXTRACTION_KEY`; the raw text is a token in `extraction_raw_texts` and
  only its SHA-256 stays in the append-only row; **the raw text is deleted when a document is verified or rejected**.
- Losing `EXTRACTION_KEY` makes stored extracted text unreadable; there is no recovery and **no key rotation yet**.
- A database backup holds only sealed data and the retained hashes; the key must be stored and backed up separately.
- Rows written before D2 are plain and cannot be rewritten (the table is append-only). Synthetic data only.
- The worker and the API both hold the key; whoever holds it can read the text.

# W4: the whole stack (2026-11-18)

Everything below uses **synthetic data only**. Nothing here has been run against a real host, because Docker was not
available where it was written. The compose file, nginx config and scripts are checked by review and by
`swasthyoid/tests/test_deploy_files.py` (the CSP hash matches the pre-render script; the example env holds no secret).
S3 (hosting and data location) is still open, so this is for a demo or staging, not for real patients.

## Docker Compose (one machine)

```
cp deploy/.env.example deploy/.env      # fill every value; never commit it
docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d --build
```

| Service | What it runs | Notes |
|---|---|---|
| `postgres` | PostgreSQL 16 | data in the `pgdata` volume |
| `api` | uvicorn, `--proxy-headers` | applies the schema at startup; `RATE_LIMIT_PER_MINUTE` per client address |
| `worker-extract` | `python -m swasthyoid.workers.extract` | idles until an OCR adapter is approved (D18) |
| `worker-safety` | `python -m swasthyoid.workers.safety` | no catalog: every check is `blocked: catalog_unavailable` (fail closed) |
| `worker-notify` | `python -m swasthyoid.workers.deliver` | the in-app inbox, and reminders on phones when `VAPID_PRIVATE_KEY` is set; no SMS or email; also deletes accounts whose day has come |
| `web` | the built web app (live API mode, landing pre-rendered) | static files only |
| `nginx` | edge proxy on port 80 | `/api` to api, the rest to web; CSP, HSTS, nosniff, no-referrer; 10 r/s per address on `/api`, 10 a minute on password sign-in |

Workers restart on failure up to five times; exit 2 is a configuration error and fails the same way each time.
**TLS:** terminate it in front of nginx (a load balancer, or a `listen 443 ssl` block with your certificates). HSTS only
takes effect over HTTPS. The CSP pins the one inline script by its hash: if `web/scripts/prerender.mjs` changes that
script, update the hash in `deploy/nginx.conf` and `deploy/vercel.json` (the test fails until you do).

**The first admin:** `accounts.seed_admin(conn, phone=..., name=..., password_hash=passwords.hashed(...))`, run once against the
database (never over HTTP). An admin's own forgotten password is replaced the same way, with `passwords.set_password(conn, id, ...,
role="admin")`: no other admin can do it in the app. Staff accounts from before 2026-12-25 have no password: an admin sets one.

**Two-step sign-in for staff:** nothing to install and no key to add; every member of staff sets it up with a free authenticator app at their next
sign-in, and the update locks nobody out. `SECOND_FACTOR_OPTIONAL_ROLES` (`doctor`, `verifier` or `doctor,verifier`) lets those two do without it; it cannot
be switched off for an admin or a reviewer, and any other value stops the start. A phone and recovery codes both lost: another admin clears it on
the staff page. **An only admin** cannot do that, so run this where the server runs, with its `DATABASE_URL` and keys:
`python -m swasthyoid.identity.second_factor reset +8801XXXXXXXXX`. It is written to the audit log.

**Deleting an account:** a patient asks for it in the app and has `ACCOUNT_DELETION_DAYS` (14) to take it back; then the delivery worker deletes the
images and every row about them, except the audit log. A backup taken before still holds the data: how long backups are kept is part of the same
legal question, so delete old dumps on a schedule.

**Reminders on phones (Web Push):** free and without an account anywhere. Make a key once with `python -m swasthyoid.devtools.vapid` and give it to the API and the
delivery worker as `VAPID_PRIVATE_KEY` (a secret: server environment only). `VAPID_SUBJECT` is a contact address for the push services, an `https://` or
`mailto:` address; without it the demo's address is sent. Without a key nothing is sent and the app says so. A new key means every phone must be turned on
again. The Hugging Face demo makes its own key at each start, because its database starts empty too.

The delivery worker is the scheduler: every 5 seconds, no other service needed. It must keep running, and a free Space sleeps after 48 hours without a
visitor. For a host where no worker can run all the time, set `DISPATCH_SECRET` (32 characters or more) and have a scheduler call `POST /api/v1/internal/dispatch`
with the header `X-Dispatch-Secret`; it runs one round, and two calls at once send nothing twice. A dose more than 30 minutes late is dropped.

| Free scheduler (read 2026-12-27) | How often | Timing | Own header |
|---|---|---|---|
| Vercel Cron, Hobby plan | once a day | any time within the hour | yes |
| GitHub Actions `schedule` | every 5 minutes at most | can be late or dropped when busy | yes |
| **cron-job.org (chosen if one is needed)** | every minute | no promise of punctuality; off after 26 failures in a row | yes |
| Cloudflare Workers cron | every minute | 10 ms of CPU a run, another account and code to keep | yes |

cron-job.org needs an account of the owner's; nothing is set up there. Sources: vercel.com/docs/cron-jobs/usage-and-pricing, docs.github.com (events that
trigger workflows), cron-job.org/en/faq, developers.cloudflare.com/workers/platform/limits.

**Checks by hand, on real phones** (nothing here can do them; synthetic data only). For each: turn it on under Reminders → Reminders on your phone, send the test
with the app closed, give a medicine a time two minutes ahead and close the app, then sign out and see that the next time brings nothing.
1. Android Chrome: the test and the dose arrive with the app closed; "Taken" writes to the medicine record; "In 10 minutes" comes once more.
2. Chrome or Edge on a computer: the same with every tab closed and the browser still running.
3. iPhone or iPad, iOS 16.4 or later: in Safari the page shows the Home Screen steps and no button to turn on; after Add to Home Screen, open the icon,
   sign in, turn it on and allow. The test arrives with the phone locked. There are no buttons on the notice: a tap opens the medicine with the same choices.
4. Notifications blocked in the phone's settings: the page says how to allow them, and the inbox still gets each notice.
5. A shared phone: sign in as a second patient without signing out the first; the first one's reminders no longer arrive.

**Synthetic demo data:** set `APP_ENV=development` in `deploy/.env`, then
`docker compose -f deploy/docker-compose.yml --env-file deploy/.env --profile demo run --rm seed`. It fills an empty
database only. The seed prints the password of its synthetic accounts. The codes a patient
reads out (consent, assisted session, caregiver) show in that patient's own app, on the Consent page; they are never logged or sent.

## The web build: pages, search and who runs the site

`npm --prefix web run build` writes one HTML file per kind of page (`web/scripts/prerender.mjs`): `index.html`, `bn.html`, `en.html` (the landing page, drawn),
`privacy.html`, `terms.html`, `demo.html` (their own sharing tags), `app.html` (every portal; `noindex`) and `404.html`, with `sitemap.xml` and `robots.txt`.
A host must choose them as `web/vercel.json` and `deploy/web.conf` do. The one inline script's hash is in their CSP (a test compares it). `npm --prefix web run site`
serves the built files by those rules and checks them in Chrome.

These are read at build time; set them where the web is built (Vercel: Project settings, Environment variables). All are public.

| Variable | What it is |
|---|---|
| `VITE_SITE_URL` | the site's own address for canonical links, sharing pictures and the sitemap; default `https://swasthyoid.vercel.app` |
| `VITE_SITE_OPERATOR` | OWNER TO FILL: the person or organisation answerable for the site |
| `VITE_SITE_EMAIL` | OWNER TO FILL: a contact address that somebody reads |
| `VITE_SITE_TEAM` | OWNER TO FILL: `Name, role; Name, role` |

While the last three are empty the public site shows nothing in their place; the development site shows the variable's name. The pictures (`icon-*.png`,
`apple-touch-icon.png`, `badge-96.png`, `favicon.ico`, `og-*.png`) are drawn from `web/public/favicon.svg` by `node scripts/icons.mjs`, only when the mark changes.

## Backup and restore

- `deploy/backup.sh` writes `deploy/backups/swasthyoid-<UTC time>.dump` (pg_dump custom format).
- `deploy/restore.sh <file.dump> --yes` stops the API and workers, replaces the database in one transaction, starts them.
- The keys are **not** in the dump. Keep `PII_KEY`, `DOCUMENT_KEY`, `EXTRACTION_KEY`, `HMAC_KEY` and `JWT_SECRET` in a
  separate place; a dump without its keys cannot be read. Back up the `documents` volume at the same time.
- A restore rehearsal is still to be done and written down (W4 exit condition).

## Going back a release

Every `schema.sql` only adds, and is applied again at each start, so a new release needs no migration step. To go back from the
end-to-end improvements (December 2026) to the release before them:

1. Stop the API and the workers, and take a backup (above).
2. `PGOPTIONS='-c swasthyoid.backup_taken=yes' psql -1 -v ON_ERROR_STOP=1 "$DATABASE_URL" -f deploy/rollback/end-to-end-improvements.sql`
3. Start the older release. It puts its own checks, triggers and functions back.

**This loses** family links (the records stay, but nobody can open them), waiting deletions, accepted-policy dates, the staff's second
step, phone-reminder devices, and first-aid and vaccination content. Without the setting in step 2 the script refuses while family links, waiting
deletions, accepted policies or that content exist. Restoring the backup brings them back. The path is tested by
`swasthyoid/tests/test_schema_rollback.py`.

## Free tier: Vercel (web) + Render (API) + Neon (database)

Check each provider's current free-tier terms before relying on them; they change.

1. **Neon:** create a project and database; copy its connection string (keep `sslmode=require`). Free compute suspends
   when idle, so the first request after a pause is slow.
2. **Render:** new Web Service from this repository, Docker, `deploy/Dockerfile.api`. Environment: `DATABASE_URL` (Neon),
   the five keys, `APP_ENV`, `RATE_LIMIT_PER_MINUTE`, `DOCUMENT_STORE=/tmp/documents`. Health check path `/health`.
   Free services sleep when idle and have no persistent disk: **uploaded documents are lost on every restart**, so this
   demonstrates the screens, not storage.
3. **Vercel:** import the repository with root `web`, build command `npm run build`, output `dist`, environment
   `VITE_API_MODE=live`. Copy `deploy/vercel.json` to `web/vercel.json` and set your Render address. `/api` is rewritten
   to Render, so the browser sees one origin and the refresh cookie (`SameSite=Strict`, path `/api/v1/auth`) works.
   Set the same long random `PROXY_SECRET` in Vercel (then redeploy) and after that in Render (see the demo backend below).
4. **Workers:** free plans have no always-on background workers. Without them notifications still appear in the in-app
   inbox (B3), but prescription checks stay queued and nothing is extracted. When you need one, run a worker with
   `--once` by hand (`python -m swasthyoid.workers.deliver --once`) against the same `DATABASE_URL`, or use a paid worker.
   Run the seed once from your own machine with `APP_ENV=development` and the Neon `DATABASE_URL`.

## Demo backend on Hugging Face (sarwarcss/swasthyoid-api, 2026-11-18)

Running, synthetic data only. `deploy/hf-space/` is a Gradio Space on ZeroGPU hardware (a ZeroGPU Space cannot move down
to CPU basic without a PRO subscription). `app.py` starts PostgreSQL in the container (as the `postgres` user; Spaces run as
root), seeds the synthetic accounts, starts the extract (PaddleOCR English, **test mode**), safety and deliver workers,
and serves the API. Gradio must own port 7860 on ZeroGPU, with SSR off, and forwards `/api` and `/health` to the API on
7870. The PaddleOCR weights are downloaded on first start and pinned by their SHA-256 manifest in an approved list built
from exactly those files.

- **Update it:** `python deploy/hf-space/push.py sarwarcss/swasthyoid-api` (needs your own `huggingface_hub` login).
- **Signing in:** every synthetic account, staff too, has the password the seed prints in the Space's Logs tab (a new one at each
  restart). The codes a patient reads out are on the Consent page of that patient's app. Staff set two-step sign-in up again after each restart, because the
  database starts empty; delete the old entry in the authenticator app then.
- **Restarts:** the database, uploads and keys start fresh; the synthetic seed runs again.
- **Checked live:** `/health`, sign-in as the seeded patient, a synthetic English prescription uploaded, PaddleOCR read
  it (document moved to `needs_review`, no failed attempts). Reading is English only; Bangla needs Jonaki.
- **`PROXY_SECRET`:** without it a caller that skips the web app can fake its address. Make one long random value (for example
  `python -c "import secrets; print(secrets.token_hex(32))"`) and never commit it. (1) Vercel: Project Settings, Environment
  Variables, Production; redeploy. (2) The Space: Settings, Variables and secrets, **New secret** (not a public variable).
  Keep this order: with the secret only on the Space, all web visitors count as one network.
- **Vercel:** `web/vercel.json` sends `/api/*` to `https://sarwarcss-swasthyoid-api.hf.space`. Set
  `VITE_API_MODE=live` in the Vercel project, or the site keeps using the mock and nothing is read.
  `deploy/hf-space/vercel.json` turns off Vercel's automatic deployments of this folder: it runs only on the Space.
