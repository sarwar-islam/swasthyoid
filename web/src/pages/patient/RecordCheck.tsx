import { useState } from "react";
import { Link } from "react-router";
import type { DocumentView, SharedIngredients, TimelineEvent } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { formatDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

const KINDS = ["review", "failed", "sameFile", "sameEntry", "differ", "noUnit", "noDose"] as const;
type Kind = (typeof KINDS)[number];
interface Issue { kind: Kind; docs: DocumentView[]; events: TimelineEvent[] }

const plain = (s = "") => toAsciiDigits(s.normalize("NFC")).toLowerCase().trim().replace(/\s+/g, " ");
function groupBy<T>(items: T[], key: (item: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return [...groups.values()];
}

/** The checked entries that no later correction replaced. */
function currentOf(events: TimelineEvent[]) {
  const replaced = new Set(events.map((e) => e.supersedes));
  return events.filter((e) => !replaced.has(e.event_id) && e.verification_status === "document_verified");
}

/** What a person should look at again: blanks, repeats and differences in what is written. String checks only: nothing here is a
 * clinical judgement, and nothing is changed. */
export function issuesOf(events: TimelineEvent[], documents: DocumentView[]): Issue[] {
  const out: Issue[] = [];
  const add = (kind: Kind, docs: DocumentView[], found: TimelineEvent[] = []) => out.push({ kind, docs, events: found });
  const docs = documents.filter((d) => d.status !== "rejected");
  for (const d of docs) if (d.status === "needs_review") add("review", [d]);
  for (const d of docs) if (d.status === "extraction_failed") add("failed", [d]);
  // the same pages, byte for byte, in the same order
  for (const g of groupBy(docs.filter((d) => d.images.length), (d) => d.images.map((i) => i.sha256).join())) if (g.length > 1) add("sameFile", g);

  const current = currentOf(events);
  const entries = current.filter((e) => ["medication", "lab_result", "allergy", "diagnosis"].includes(e.event_type));
  for (const g of groupBy(entries, (e) => JSON.stringify([e.event_type, e.date, Object.entries(e.payload).map(([k, v]) => [k, plain(String(v))]).sort()])))
    if (g.length > 1) add("sameEntry", [], g);
  const labs = current.filter((e) => e.event_type === "lab_result" && e.payload.test_name && e.payload.result);
  for (const g of groupBy(labs, (e) => JSON.stringify([plain(e.payload.test_name), plain(e.payload.unit), e.date])))
    if (new Set(g.map((e) => plain(e.payload.result))).size > 1) add("differ", [], g);
  for (const e of labs) if (!e.payload.unit && /^\d+(\.\d+)?$/.test(plain(e.payload.result))) add("noUnit", [], [e]);
  for (const e of current) if (e.event_type === "medication" && !e.payload.dose_instruction) add("noDose", [], [e]);
  return out;
}

const MAX_NAMES = 16; // as swasthyoid/medicines.py

/** Two different medicine names with the same ingredient (POST /medicines/shared). Asked only on the patient's tap, because the names
 * are looked up in the public registry. It compares names, never doses, and "none found" is never called safe. */
function SameIngredient({ events }: { events: TimelineEvent[] }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const medicines = currentOf(events).filter((e) => e.event_type === "medication" && e.payload.name_as_written)
    .sort((a, b) => b.date.localeCompare(a.date));
  const all = [...new Set(medicines.map((e) => e.payload.name_as_written))];
  const names = all.slice(0, MAX_NAMES);
  const [state, setState] = useState<{ busy?: boolean; error?: unknown; found?: SharedIngredients }>({});
  if (names.length < 2) return null;
  async function look() {
    setState({ busy: true });
    try {
      setState({ found: await api.request<SharedIngredients>("POST", "/medicines/shared", { body: { names } }) });
    } catch (error) {
      setState({ error });
    }
  }
  const { busy, error, found } = state;
  return (
    <section className="card section stack" aria-labelledby="rc-shared">
      <h2 id="rc-shared">{t("rc.shared")}</h2>
      <p className="muted">{t("rc.shared.what")}</p>
      {!found && !busy && <div className="actions"><button type="button" onClick={look}>{t("rc.shared.look")}</button></div>}
      {busy && <Loading lines={2} />}
      <ErrorNote error={error} />
      {found && (
        <div className="stack" role="status">
          {found.shared.length === 0 && <p>{t(names.length - found.unknown.length > 1 ? "rc.shared.none" : "rc.shared.tooFew")}</p>}
          {found.shared.length > 0 && <p className="notice">{t("rc.shared.ask")}</p>}
          {found.shared.map((s) => (
            <div key={s.ingredient}>
              <h3>{t("med.ingredient")}: <bdi>{s.ingredient}</bdi></h3>
              <ul className="list">
                {medicines.filter((e) => s.names.includes(e.payload.name_as_written)).map((e) => (
                  <li key={e.event_id} className="hs-row"><Link className="rc-link" to={`/patient/timeline#event-${e.event_id}`}>
                    <bdi>{e.payload.name_as_written}</bdi> · {formatDate(e.date, lang)}</Link></li>
                ))}
              </ul>
            </div>
          ))}
          {found.unknown.length > 0 && <p>{t("rc.shared.unknown")} <bdi>{found.unknown.join(", ")}</bdi></p>}
          {all.length > names.length && <p>{t("rc.shared.newest", { n: formatNumber(MAX_NAMES, lang) })}</p>}
        </div>
      )}
    </section>
  );
}

/** The patient's list of things to look at in their own record before showing it to a doctor. */
export function RecordCheck() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), [claims?.sub]);
  const docs = useLoad(() => api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`), [claims?.sub]);
  const error = events.error ?? docs.error;
  const ready = !events.loading && !docs.loading && !error;
  const issues = ready ? issuesOf(events.data ?? [], docs.data ?? []) : [];
  const empty = ready && !events.data?.length && !docs.data?.length;
  return (
    <>
      <h1>{t("rc.title")}</h1>
      <p className="notice">{t("rc.intro")}</p>
      {events.loading || docs.loading ? <Loading lines={3} /> : <ErrorNote error={error} onRetry={() => { events.reload(); docs.reload(); }} />}
      {/* an empty list never means the record is right */}
      {ready && issues.length === 0 && <p className="card" role="status">{t(empty ? "tl.empty" : "rc.clean")}</p>}
      {ready && issues.length > 0 && <p role="status"><strong>{t("rc.found", { n: formatNumber(issues.length, lang) })}</strong></p>}
      {KINDS.map((kind) => [kind, issues.filter((i) => i.kind === kind)] as const).filter(([, found]) => found.length > 0).map(([kind, found]) => (
        <section key={kind} className="card section" aria-labelledby={`rc-${kind}`}>
          <h2 id={`rc-${kind}`}>{t(`rc.${kind}` as Key)} ({formatNumber(found.length, lang)})</h2>
          <p className="muted">{t(`rc.${kind}.what` as Key)}</p>
          <ul className="list">
            {found.map((issue) => (
              <li key={[...issue.docs.map((d) => d.id), ...issue.events.map((e) => e.event_id)].join()} className="hs-row">
                {issue.docs.map((d) => <Link key={d.id} className="rc-link" to={`/patient/documents/${d.id}`}>{t(`doc.${d.doc_type}`)} · {formatDate(d.created_at, lang)}</Link>)}
                {issue.events.map((e) => (
                  <Link key={e.event_id} className="rc-link" to={`/patient/timeline#event-${e.event_id}`}>
                    <bdi>{[e.payload.name_as_written ?? e.payload.test_name ?? e.payload.allergy_text ?? e.payload.diagnosis_text, e.payload.result, e.payload.unit]
                      .filter(Boolean).join(" ")}</bdi> · {formatDate(e.date, lang)}</Link>
                ))}
              </li>
            ))}
          </ul>
        </section>
      ))}
      {ready && <SameIngredient events={events.data ?? []} />}
    </>
  );
}
