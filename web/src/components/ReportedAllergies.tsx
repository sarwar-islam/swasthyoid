import type { ReportedAllergies as Data } from "../api/types";
import { formatDateTime, useI18n } from "../i18n/i18n";
import type { Key } from "../i18n/strings";
import { useLoad, useSession } from "../session";
import { ErrorNote, Loading, ProvenanceBadge, Section } from "./ui";

/** Allergies the patient told of, against the medicines on their verified papers (3.1; safety/reported.py). Always marked as not
 * verified and kept apart from the M6 alerts. What could not be compared is said, never left out. With `matchesOnly` it shows
 * nothing unless something fits (or could not be loaded): for pages that are about something else. `version` reloads it. */
export function ReportedAllergies({ patientId, matchesOnly = false, version }: { patientId: string | undefined; matchesOnly?: boolean; version?: unknown }) {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const mine = claims?.sub === patientId;
  const who = mine ? "patient" : "doctor";
  const got = useLoad(() => api.request<Data>("GET", `/patients/${patientId}/reported-allergies`), [patientId, version]);
  if (!got.data) return got.loading ? (matchesOnly ? null : <Loading />) : <ErrorNote error={got.error} onRetry={got.reload} />;
  const d = got.data;
  const shown = matchesOnly ? d.allergies.filter((a) => a.status === "match") : d.allergies;
  if (shown.length === 0 && (matchesOnly || mine)) return null;
  const names = (xs: Data["unchecked_medicines"]) => xs.map((m) => m.name_as_written ?? t("chk.unnamed")).join(", ");
  return (
    <Section id="told-allergies" title={t(`told.title.${who}`)} className="reported-section">
      <p><ProvenanceBadge value="patient_reported" /> {t("told.what")}</p>
      {shown.length === 0 && <p className="muted">{t("told.none")}</p>}
      <ul className="list">
        {shown.map((a) => (
          <li key={a.event_id} className={`stack ${a.status === "match" ? "notice" : ""}`}>
            <strong><bdi>{a.text ?? t("told.unnamed")}</bdi></strong>
            {a.status === "match"
              ? <p role={matchesOnly ? undefined : "status"}>{t(`told.match.${who}`, { list: names(a.medicines) })}</p>
              : <p>{t(`told.${a.status}` as Key)}{a.status === "not_checked" && mine && ` ${t("told.tellDoctor")}`}</p>}
            {a.partly && <p>{t("told.partly")}</p>}
          </li>
        ))}
      </ul>
      {!matchesOnly && <>
        {d.checking && <p className="notice">{t("told.checking")}</p>}
        {d.reason && <p className="notice">{t("told.noCatalog")}</p>}
        {!d.reason && d.unchecked_medicines.length > 0 && <p>{t("told.unchecked", { list: names(d.unchecked_medicines) })}</p>}
        {d.checked_at && shown.length > 0 && <p className="muted">{t("told.checkedAt", { when: formatDateTime(d.checked_at, lang) })}</p>}
      </>}
    </Section>
  );
}
