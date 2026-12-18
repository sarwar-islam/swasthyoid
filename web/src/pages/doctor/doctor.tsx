import { AlertTriangle, BadgeCheck, ShieldAlert } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Link, Outlet } from "react-router";
import { ApiError } from "../../api/client";
import type { DoctorConsent, StaffMe } from "../../api/types";
import { localDigits, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";

/** Consents this doctor confirmed in this tab. Only their ids are kept, in sessionStorage, so a reload asks the server again
 * and keeps the record open while the consent is active. The server stays the judge of every read; this list only remembers
 * which patients to show. */
const OpenPatients = createContext<{ open: DoctorConsent[]; remember: (c: DoctorConsent) => void; restoring: boolean } | null>(null);
const OPEN_KEY = "swasthyoid.doctor.open"; // consent ids only, this tab only

function storedIds(): string[] {
  try {
    const ids: unknown = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function useOpenPatients() {
  const value = useContext(OpenPatients);
  if (!value) throw new Error("useOpenPatients needs the doctor portal");
  return value;
}

/** Seconds left until `iso` (0 once passed), ticking every second. */
export function useSecondsLeft(iso: string | null): number {
  // worked out on every render, so a consent that arrives later (after a reload) never shows a stale 0 ("ended") first
  const [, tick] = useState(0);
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000)) : 0;
}

/** Seconds left on an opened patient's consent; 0 once it is no longer active. D-08: asks the server again every 15 s and when the
 * tab gets focus, so a revocation shows without a reload. A failed check changes nothing here; the server refuses every read of
 * a revoked consent on its own. */
export function useConsentLeft(consent: DoctorConsent | undefined): number {
  const { api } = useSession();
  const { remember } = useOpenPatients();
  const active = consent?.status === "active";
  useEffect(() => {
    if (!consent || !active) return;
    let current = true; // a late answer about an old consent must not replace a newer one of the same patient
    const ended = (status: DoctorConsent["status"]) => { if (current) remember({ ...consent, status }); };
    const check = () => {
      api.request<DoctorConsent>("GET", `/consents/requests/${consent.id}`)
        .then((now) => { if (now.status !== "active") ended(now.status); })
        .catch((e) => { if (e instanceof ApiError && e.status === 404) ended("revoked"); });
    };
    const timer = window.setInterval(check, 15_000);
    window.addEventListener("focus", check);
    return () => { current = false; window.clearInterval(timer); window.removeEventListener("focus", check); };
  }, [consent?.id, active]); // re-arm only when the consent or its state changes
  return useSecondsLeft(active ? consent.expires_at : null);
}

export function clock(seconds: number, lang: "bn" | "en"): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return localDigits(`${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`, lang);
}

/** The signed-in staff member's own status (GET /me for staff: APPROVED, not built; mocked). */
export function useMe() {
  const { api } = useSession();
  return useLoad(() => api.request<StaffMe>("GET", "/me"), []);
}

/** Around every doctor page: the status banner when the doctor is not verified, and the session's open patients. */
export function DoctorFrame() {
  const { t } = useI18n();
  const me = useMe();
  const { api } = useSession();
  const [open, setOpen] = useState<DoctorConsent[]>([]);
  const [restoring, setRestoring] = useState(() => storedIds().length > 0);
  const remember = (c: DoctorConsent) => setOpen((list) => [c, ...list.filter((x) => x.patient_id !== c.patient_id)]);
  useEffect(() => { // after a reload: ask the server for each kept consent; only active ones come back
    const ids = storedIds();
    if (!ids.length) return;
    Promise.all(ids.map((id) => api.request<DoctorConsent>("GET", `/consents/requests/${id}`).catch(() => null)))
      .then((list) => setOpen((now) => [...now, ...list.filter((c): c is DoctorConsent => c?.status === "active"
        && !now.some((x) => x.patient_id === c.patient_id))]))
      .finally(() => setRestoring(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once per page load
  useEffect(() => {
    if (restoring) return; // do not overwrite the kept ids before they are read back
    try {
      sessionStorage.setItem(OPEN_KEY, JSON.stringify(open.filter((c) => c.status === "active").map((c) => c.id)));
    } catch {
      /* not kept: a reload forgets the open patients */
    }
  }, [open, restoring]);
  const status = me.data?.status;
  const banner: ReactNode = !me.data || status === "verified" ? null : (
    <div className={`status-banner ${status}`} role="status">
      {status === "suspended" ? <ShieldAlert size={20} aria-hidden="true" /> : <AlertTriangle size={20} aria-hidden="true" />}
      <span>{t(status === "suspended" ? "dstatus.suspended" : me.data.credential ? "dstatus.pending" : "dstatus.none")}</span>
      <Link to="/doctor/credentials">{t("dstatus.toCredentials")}</Link>
    </div>
  );
  return (
    <OpenPatients.Provider value={{ open, remember, restoring }}>
      {banner}
      <Outlet />
    </OpenPatients.Provider>
  );
}

export function StatusChipStaff({ status }: { status: StaffMe["status"] }) {
  const { t } = useI18n();
  return <span className={`chip ${status === "verified" ? "chip-verified" : "chip-needs_review"}`}>
    {status === "verified" && <BadgeCheck size={14} aria-hidden="true" />}{t(`dstatus.label.${status}`)}</span>;
}
