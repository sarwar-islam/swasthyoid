import { Bell, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import type { PatientNotification } from "../../api/types";
import { ErrorNote, Loading, Reviewed } from "../../components/ui";
import { formatDateTime, formatSlot, localDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

/** C3 in-app inbox (GAP, F6). Notices only: nothing here grants access. Consent, new-device and emergency-access notices are
 * security notices (FRD C3): there is no setting to switch them off, only "mark as read". */
export function Inbox() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const list = useLoad(() => api.request<PatientNotification[]>("GET", "/notifications"), []);
  const [error, setError] = useState<unknown>(null);

  async function markRead(n: PatientNotification) {
    setError(null);
    try {
      await api.request("POST", `/notifications/${n.id}/read`);
      list.reload();
    } catch (e) {
      setError(e);
    }
  }

  const what = (n: PatientNotification) => n.categories.map((k) => t(`cat.${k}` as Key)).join(", ");
  const someone = (n: PatientNotification) => n.actor_name ?? t("history.someone");
  const TEXT: Record<Exclude<PatientNotification["kind"], "emergency_access">, Key> = {
    consent_request: "inbox.consent", consent_granted: "inbox.consentGranted",
    assist_request: "inbox.assist", caregiver_request: "inbox.caregiver", caregiver_granted: "inbox.caregiverGranted",
    new_device: "inbox.newDevice", password_changed: "inbox.passwordChanged", phone_changed: "inbox.phoneChanged", account_deletion: claims?.guardian ? "fam.del.notice" : "inbox.accountDeletion", handover: "inbox.handover",
    reminder: "inbox.reminder", medicine_low: "inbox.medicineLow", vaccine_date: "inbox.vaccineDate", reported_allergy: "inbox.reportedAllergy",
    appointment_approved: "inbox.aptApproved", appointment_declined: "inbox.aptDeclined", appointment_cancelled: "inbox.aptCancelled",
    vital_critical: "vitals.critical", vital_flagged: "vitals.flagged", // M13: the approved rule text follows (P6)
  };
  const text = (n: PatientNotification) => n.kind === "emergency_access"
    ? t("inbox.emergency", { name: someone(n), facility: n.facility ?? "" })
    : t(TEXT[n.kind], { name: someone(n), what: what(n), device: n.device ?? t("sessions.unknown"), time: localDigits(n.time ?? "", lang),
                         when: n.starts_at ? formatSlot(n.starts_at, lang) : "" });
  const appointment = (n: PatientNotification) => n.kind.startsWith("appointment_");
  const reminder = (n: PatientNotification) => n.kind === "reminder" || n.kind === "medicine_low";
  const vital = (n: PatientNotification) => n.kind === "vital_critical" || n.kind === "vital_flagged";

  return (
    <>
      <h1>{t("nav.inbox")}</h1>
      <ErrorNote error={error ?? list.error} />
      {list.loading && !list.data && <Loading />}
      {list.data?.length === 0 && <p className="muted">{t("inbox.empty")}</p>}
      <ul className="list">
        {list.data?.map((n) => (
          <li key={n.id} className={`card stack${n.kind === "emergency_access" ? " notice" : ""}`}>
            <div className="row">
              <span className="muted">{formatDateTime(n.created_at, lang)}</span>
              {!n.read_at && <span className="chip chip-needs_review">{t("inbox.new")}</span>}
            </div>
            <p id={`note-${n.id}`}>{n.kind === "emergency_access" || n.kind === "vital_critical" ? <ShieldAlert size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />} {text(n)}</p>
            {vital(n) && n.message && <Reviewed text={n.message} />}
            {n.kind !== "caregiver_request" && !reminder(n) && !appointment(n) && !vital(n) && n.kind !== "reported_allergy" && n.kind !== "vaccine_date" && <p className="muted">{t("inbox.security")}</p>}
            <div className="actions">
              {vital(n) ? (
                <>
                  {n.kind === "vital_critical" && <Link className="btn btn-emergency" to="/patient/emergency">{t("emergency.open")}</Link>}
                  <Link to="/patient/vitals">{t("inbox.readings")}</Link>
                </>
              ) : n.kind === "emergency_access"
                ? <Link to="/patient/consent?tab=past">{t("inbox.history")}</Link>
                : appointment(n) ? <Link to="/patient/appointments">{t("nav.appointments")}</Link>
                : n.kind === "reported_allergy" ? <Link to="/patient/own-history">{t("inbox.openAllergy")}</Link>
                : n.kind === "vaccine_date" ? <Link to="/patient/vaccinations">{t("vac.title")}</Link>
                : reminder(n) ? <Link to="/patient/reminders">{t("inbox.openReminders")}</Link>
                : n.kind === "new_device" ? <Link to="/patient/more">{t("sessions.title")}</Link>
                : n.kind === "handover" ? <Link to="/patient/family">{t("fam.title")}</Link>
                : ["password_changed", "phone_changed", "account_deletion"].includes(n.kind) ? <Link to="/patient/account">{t("account.title")}</Link>
                : <Link to={`/patient/consent${["caregiver_request", "consent_request", "assist_request"].includes(n.kind) ? "?tab=requests" : ""}`}>{t(n.kind === "caregiver_request" ? "inbox.answer" : "pqr.toConsent")}</Link>}
              {!n.read_at && <button type="button" aria-describedby={`note-${n.id}`} onClick={() => markRead(n)}>{t("inbox.read")}</button>}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
