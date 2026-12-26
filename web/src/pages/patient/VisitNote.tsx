import { useEffect, useState, type FormEvent } from "react";
import type { VisitNote as Note } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { Dictate } from "../../components/Voice";
import { formatDate, formatNumber, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";

const MAX = 2000; // the server's limit (api/entries.py)

/** What the patient wants to tell or ask the next doctor: one text in their own words. A doctor they gave timeline access to reads it
 * at the top of the summary, and it is on the printed summary. Saving replaces it; saving it empty removes it. */
export function VisitNote() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const note = useLoad(() => api.request<Note>("GET", "/me/visit-note"), []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<"vn.saved" | "vn.cleared" | null>(null);
  useEffect(() => { if (note.data) setText(note.data.text); }, [note.data]);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(null);
    setBusy(true);
    try {
      const kept = await api.request<Note>("PUT", "/me/visit-note", { body: { text } });
      setDone(kept.text ? "vn.saved" : "vn.cleared");
      note.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <h1>{t("vn.title")}</h1>
      <p className="notice">{t("vn.intro")}</p>
      {note.loading && !note.data ? <Loading lines={2} /> : <ErrorNote error={note.error} onRetry={note.reload} />}
      {note.data && (
        <form className="card section" onSubmit={save}>
          <div className="field">
            <label htmlFor="vn-text">{t("vn.label")}</label>
            <textarea id="vn-text" rows={8} maxLength={MAX} value={text} aria-describedby="vn-hint" onChange={(e) => { setText(e.target.value); setDone(null); }} />
            <span id="vn-hint" className="hint">{t("vn.hint")} {t("vn.count", { n: formatNumber(text.length, lang), max: formatNumber(MAX, lang) })}</span>
          </div>
          {note.data.written_at && <p className="muted">{t("vn.written", { date: formatDate(note.data.written_at, lang) })}</p>}
          <ErrorNote error={error} />
          {done && <p className="ok-note" role="status">{t(done)}</p>}
          <div className="actions"><button type="submit" className="btn-primary" disabled={busy || text.trim() === note.data.text}>{t("vitals.save")}</button>
            <Dictate onText={(said) => { setText((x) => `${x} ${said}`.trim().slice(0, MAX)); setDone(null); }} /></div>
        </form>
      )}
    </>
  );
}
