import { Printer } from "lucide-react";
import { Link } from "react-router";
import type { Me, Reminder } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { formatDate, formatNumber, useI18n } from "../../i18n/i18n";
import { printPage } from "../../save";
import { useLoad, useSession } from "../../session";
import { PrintHead } from "./HealthSummary";
import { dhakaDay } from "./Timeline";

const DAYS = 30;
const DAY_MS = 86_400_000;

/** What the patient noted for one medicine on each of the last 30 days, oldest first, and the days with nothing noted since their first
 * note. A day with no note is only that: whether the medicine was taken is not known. */
export function tally(log: Reminder["log"], now: Date) {
  const first = log.reduce((min, x) => (x.at < min ? x.at : min), now.toISOString());
  const days = Array.from({ length: DAYS }, (_, i) => {
    const date = dhakaDay(new Date(now.getTime() - (DAYS - 1 - i) * DAY_MS));
    const count = (action: string) => log.filter((x) => x.action === action && dhakaDay(x.at) === date).length;
    return { date, taken: count("taken"), skipped: count("skipped") };
  });
  const sum = (k: "taken" | "skipped") => days.reduce((n, d) => n + d[k], 0);
  return { days, taken: sum("taken"), skipped: sum("skipped"), blank: days.filter((d) => d.date >= dhakaDay(first) && !d.taken && !d.skipped).length };
}

/** The last 30 days of "taken" and "skipped", to look back on or to print for a doctor. Counts only: nothing is called good or bad. */
export function MedicineLog() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const list = useLoad(() => api.request<Reminder[]>("GET", "/reminders"), []);
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const n = (value: number) => formatNumber(value, lang);
  const rows = (list.data ?? []).filter((r) => r.kind === "medicine").map((r) => ({ r, ...tally(r.log, new Date()) })).filter((x) => x.taken || x.skipped);
  return (
    <>
      <h1>{t("ml.title")}</h1>
      <p className="muted">{t("ml.intro")}</p>
      <PrintHead me={me.data} />
      <ErrorNote error={list.error ?? me.error} onRetry={() => { list.reload(); me.reload(); }} />
      {list.loading ? <Loading /> : !list.error && rows.length === 0 && <p className="card">{t("ml.none")} <Link to="/patient/reminders">{t("more.reminders")}</Link></p>}
      {rows.map(({ r, days, taken, skipped, blank }) => (
        <section key={r.id} className="card section" aria-labelledby={`ml-${r.id}`}>
          <h2 id={`ml-${r.id}`}><bdi>{r.as_written}</bdi></h2>
          {!r.source_event_id && <p className="muted">{t("rem.own.label")}</p>}
          <p>{t("rem.taken")}: <strong>{t("ml.times", { n: n(taken) })}</strong> · {t("rem.skipped")}: <strong>{t("ml.times", { n: n(skipped) })}</strong> · {t("ml.blank")}: <strong>{t("ml.days", { n: n(blank) })}</strong></p>
          {/* the same days as marks; the words above and below say it for a screen reader */}
          <ol className="med-days" aria-hidden="true">{days.map((d) => (
            <li key={d.date} className={d.skipped ? "skipped" : d.taken ? "taken" : undefined}><span>{n(Number(d.date.slice(8)))}</span>{d.taken > 0 && "✓"}{d.skipped > 0 && "✕"}</li>))}</ol>
          <p className="muted">{t("ml.legend")}</p>
          {skipped > 0 && <p>{t("ml.skippedOn", { dates: days.filter((d) => d.skipped).map((d) => formatDate(d.date, lang)).join(", ") })}</p>}
        </section>
      ))}
      {rows.length > 0 && <div className="actions"><button type="button" className="btn-primary" disabled={!me.data} onClick={printPage}>
        <Printer size={18} aria-hidden="true" />{t("hs.print")}</button></div>}
    </>
  );
}
