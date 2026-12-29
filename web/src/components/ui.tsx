import { AlertTriangle, CheckCircle2, ChevronRight, Copy, FileCheck2, Phone, Siren, UserCheck, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { ApiError } from "../api/client";
import type { CheckedBy, ContentSource, DocStatus, Provenance, ReviewedText } from "../api/types";
import { EMERGENCY_MESSAGE } from "../content/reviewerPending";
import { formatDate, hasWord, useI18n } from "../i18n/i18n";
import type { Key } from "../i18n/strings";

/** Text for an error: the matching `err.<code>` string, or the generic one. Never a raw server message. */
export function useErrorText() {
  const { t } = useI18n();
  return (error: unknown): string => {
    const key = error instanceof ApiError ? `err.${error.code}` : "";
    return hasWord(key) ? t(key) : t("common.error");
  };
}

/** An error in words; with `onRetry`, a button to try the same request again. */
export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const text = useErrorText();
  const { t } = useI18n();
  return error ? (
    <p className="error-note" role="alert"><AlertTriangle size={18} aria-hidden="true" />{text(error)}
      {onRetry && <button type="button" className="btn-link" onClick={onRetry}>{t("common.retry")}</button>}</p>
  ) : null;
}

/** Loading: the words for screen readers; with `lines`, grey placeholder blocks the shape of what is coming. */
export function Loading({ lines = 0 }: { lines?: number }) {
  const { t } = useI18n();
  if (!lines) return <p role="status" className="muted">{t("common.loading")}</p>;
  return (
    <div role="status" className="skeleton">
      <span className="sr-only">{t("common.loading")}</span>
      {Array.from({ length: lines }, (_, i) => <div key={i} className="skeleton-line" aria-hidden="true" />)}
    </div>
  );
}

/** UX-3: copy a value; the result is announced beside the button (no layout shift). A blocked clipboard says so, and the
 * value stays on screen to read out. */
export function CopyButton({ value, label, done = "home.copied" }: { value: string; label: Key; done?: Key }) {
  const { t } = useI18n();
  const [state, setState] = useState<"idle" | "ok" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setState("ok");
    } catch {
      setState("failed");
    }
  };
  return (
    <span className="copy-row">
      <button type="button" onClick={copy}><Copy size={18} aria-hidden="true" />{state === "ok" ? t(done) : t(label)}</button>
      <span role="status" className="copy-status muted">{state === "failed" ? t("common.copyFailed") : ""}</span>
    </span>
  );
}

export type Mark = "staff" | "patient" | "patient_reported";

/** An entry's mark. A server that does not say who checked it yet gives the weaker one, never the staff mark. */
export const markOf = (e: { verification_status?: Provenance; checked_by: CheckedBy }): Mark =>
  (e.verification_status === "patient_reported" || e.checked_by === null ? "patient_reported" : e.checked_by ?? "patient");

/** Checked by a verifier, checked by the patient, or only reported (audit C-05): icon + words + style, never colour alone.
 * `chw`: a reported reading a health worker measured (primary care); still the unverified style, with its own words. */
export function ProvenanceBadge({ value, chw = false }: { value: Mark; chw?: boolean }) {
  const { t } = useI18n();
  const Icon = { staff: FileCheck2, patient: UserCheck, patient_reported: UserRound }[value];
  const label = value === "patient_reported" && chw ? "prov.chw_measured" : `prov.${value}` as const;
  return <span className={`badge badge-${value}`}><Icon size={16} aria-hidden="true" />{t(label)}</span>;
}

/** Whether an entry is a reading a health worker measured (its payload's source). */
export const byChw = (e: { payload?: Record<string, string> }) => e.payload?.source === "chw_measured";

export function StatusChip({ status }: { status: DocStatus }) {
  const { t } = useI18n();
  return <span className={`chip chip-${status}`}>{status === "verified" && <CheckCircle2 size={14} aria-hidden="true" />}{t(`status.${status}`)}</span>;
}

/** While a modal is open the page behind it does not scroll, so the backdrop always covers what is on screen. */
export function useScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = previous; };
  }, [locked]);
}

/** A confirmation step for actions that cannot be undone (revoke, reject). Focus starts on the safe choice; Escape cancels. */
export function ConfirmDialog({ open, title, confirmLabel, cancelLabel, onConfirm, onCancel, danger = true, children }:
  { open: boolean; title: string; confirmLabel: string; cancelLabel?: string; onConfirm: () => void; onCancel: () => void; danger?: boolean;
    children?: ReactNode }) {
  const { t } = useI18n();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const id = useId(); // the idle warning can open above another dialog
  useScrollLock(open);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [open, onCancel]);
  if (!open) return null;
  // at the root of the page: no header or card around it can clip or stack above the backdrop
  return createPortal(
    <div className="dialog-backdrop">
      <div role="alertdialog" aria-modal="true" aria-labelledby={`${id}-title`} aria-describedby={children ? `${id}-body` : undefined}
           className="dialog card">
        <p id={`${id}-title`} className="dialog-title">{title}</p>
        {children && <div id={`${id}-body`}>{children}</div>}
        <div className="actions">
          <button type="button" ref={cancelRef} onClick={onCancel}>{cancelLabel ?? t("common.cancel")}</button>
          <button type="button" className={danger ? "btn-danger" : "btn-primary"} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Section({ title, children, id, className = "" }: { title: string; children: ReactNode; id: string; className?: string }) {
  return (
    <section aria-labelledby={id} className={`section ${className}`.trim()}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** A row that leads somewhere: a round icon, its name, and what helps to choose it. */
export function RowLink({ to, icon: Icon, title, children }: { to: string; icon: LucideIcon; title: ReactNode; children?: ReactNode }) {
  return (
    <Link to={to} className="rowlink"><span className="disc"><Icon size={24} aria-hidden="true" /></span>
      <span><strong>{title}</strong>{children && <> {children}</>}</span><ChevronRight size={22} aria-hidden="true" /></Link>
  );
}

/** Text from the clinical reviewer (or the server's rules) in the current language. A REVIEWER-PENDING placeholder is marked as
 * such, in words, so nobody mistakes it for approved clinical wording. */
export function Reviewed({ text, as: Tag = "p" }: { text: ReviewedText; as?: "p" | "span" | "strong" }) {
  const { lang, t } = useI18n();
  return (
    <Tag className={text.status === "approved" ? undefined : "reviewer-pending"} title={text.status === "approved" ? undefined : t("reviewer.pending")}>
      {/* reviewer-authored copy is shown as written: drug names and IDs keep their English digits */}
      {lang === "bn" ? text.bn : text.en}
    </Tag>
  );
}

/** Where approved content is from, and when a clinician approved it. */
export function SourceLine({ source, approvedAt }: { source: ContentSource; approvedAt?: string | null }) {
  const { t, lang } = useI18n();
  const name = `${source.name}, ${formatDate(source.date, lang)}`;
  return (
    <p className="muted">{t("content.source")} {source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer">{name}</a> : name}
      {approvedAt && <> · {t("content.approved", { date: formatDate(approvedAt, lang) })}</>}</p>
  );
}

/** The emergency card: the 999 call button always works, with no server needed. The message shows once the reviewer has approved it. */
export function EmergencyCard({ advice = false }: { advice?: boolean }) {
  const { t } = useI18n();
  return (
    <section className="card emergency-card" role="alert" aria-labelledby="emergency-title">
      <h2 id="emergency-title"><Siren size={24} aria-hidden="true" />{t("emergency.title")}</h2>
      {EMERGENCY_MESSAGE.status === "approved" && <Reviewed text={EMERGENCY_MESSAGE} />}
      {advice && <p>{t("emergency.seekCare")}</p>}
      <a className="btn btn-emergency" href="tel:999"><Phone size={20} aria-hidden="true" />{t("emergency.call")}</a>
    </section>
  );
}
