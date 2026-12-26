import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useLocation } from "react-router";
import type { LabTest, LabTestInfo } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";

const plain = (s: string) => ` ${s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim()} `;
/** The tests that a name could mean: what was typed is part of one of its names, or one of its names is part of what a report says
 * ("S. Creatinine (Jaffe)"). Every match is shown; the patient picks. */
export function matching(tests: LabTest[], text: string): LabTest[] {
  const said = plain(text);
  if (!said.trim()) return tests;
  return tests.filter((test) => [test.name, test.name_bn, ...test.also, ...test.name.split(/[()/]/)].map(plain)
    .some((name) => name.trim() && (name.includes(said.trimEnd()) || said.includes(name))));
}

/** What the source says the test is and is used for, in its own English words. Never what a result means. */
function About({ test }: { test: LabTest }) {
  const { t } = useI18n();
  const { api } = useSession();
  const info = useLoad(() => api.request<LabTestInfo>("POST", "/lab-tests/about", { body: { id: test.id } }), []);
  if (info.loading) return <Loading lines={2} />;
  if (!info.data) return <ErrorNote error={info.error} onRetry={info.reload} />;
  const { parts, url } = info.data;
  if (!url) return <p>{t("lt.noInfo")}</p>;
  return (
    <div className="stack">
      <p className="muted">{t("med.english")}</p>
      {parts.map((part) => (
        <section key={part.heading} lang="en">
          {part.heading && <h3>{part.heading}</h3>}
          {part.lines.map((line) => <p key={line}>{line}</p>)}
        </section>
      ))}
      <a href={url} target="_blank" rel="noreferrer">{t("med.read")} <ExternalLink size={16} aria-hidden="true" /></a>
    </div>
  );
}

function TestCard({ test }: { test: LabTest }) {
  const { t, lang } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <li className="card stack">
      <h2>{lang === "bn" ? test.name_bn : test.name}</h2>
      <div className="actions">
        <button type="button" aria-expanded={open} aria-label={`${t("lt.what")}: ${lang === "bn" ? test.name_bn : test.name}`} onClick={() => setOpen(!open)}>{t("lt.what")}</button>
      </div>
      {open && <About test={test} />}
    </li>
  );
}

/** "What is this lab test?" (swasthyoid/labtests.py). General facts only: no normal range and nothing about the patient's own result.
 * Opened from a timeline result, it looks for that test's name. The name stays in the browser; only the picked test is asked about. */
export function LabTests() {
  const { t } = useI18n();
  const { api } = useSession();
  const [text, setText] = useState(String((useLocation().state as { query?: unknown } | null)?.query ?? "").slice(0, 100));
  const tests = useLoad(() => api.request<LabTest[]>("GET", "/lab-tests"), []);
  const found = matching(tests.data ?? [], text);
  return (
    <>
      <h1>{t("lt.title")}</h1>
      <p className="notice">{t("lt.warning")}</p>
      <div className="field">
        <label htmlFor="lt-name">{t("lt.label")}</label>
        <input id="lt-name" type="search" value={text} maxLength={100} autoComplete="off" onChange={(e) => setText(e.target.value)} />
      </div>
      {tests.loading && <Loading lines={3} />}
      <ErrorNote error={tests.error} onRetry={tests.reload} />
      {tests.data && (found.length
        ? <ul className="list stack">{found.map((test) => <TestCard key={test.id} test={test} />)}</ul>
        : <p role="status">{t("lt.none")}</p>)}
      <p className="muted">{t("lt.source")}</p>
    </>
  );
}
