import { AlertTriangle } from "lucide-react";
import { useI18n, isoFromDayFirst, toAsciiDigits } from "../i18n/i18n";
import type { Key } from "../i18n/strings";

// the same bounds as the server (api/m1.py): a typing check, from 1900 to today in Bangladesh (UTC+6)
export const DOB_MIN = "1900-01-01";
export const dobMax = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

/** "17/08/1965" (Bangla or English digits) as a date that can be a birthday, or null. */
export function birthDate(text: string): string | null {
  const iso = isoFromDayFirst(text);
  return iso && iso >= DOB_MIN && iso <= dobMax() ? iso : null;
}

/** A Bangladesh mobile number as the server keeps it (pii.py normalize_phone), "+8801XXXXXXXXX", or null. */
export function mobileNumber(text: string): string | null {
  const m = /^(?:\+?88)?(01[3-9]\d{8})$/.exec(toAsciiDigits(text).replace(/[\s-]/g, ""));
  return m && `+88${m[1]}`;
}

/** What is wrong with a field, read out politely when it appears; the space is always there, or a screen reader misses the first one. */
export function FieldError({ id, error, hint }: { id: string; error?: Key | false | null; hint?: Key }) {
  const { t } = useI18n();
  return (
    <div id={id} aria-live="polite">
      {error && <p className="error-note"><AlertTriangle size={18} aria-hidden="true" />{t(error)}{hint && <> {t(hint)}</>}</p>}
    </div>
  );
}

/** The form's first field with a problem gets the focus (a group: its first box). */
export const focusField = (id: string) => {
  const field = document.getElementById(id);
  (field?.matches("fieldset") ? field.querySelector("input") : field)?.focus();
};

const PARTS = [["day", "login.dobDay", 2], ["month", "login.dobMonth", 2], ["year", "login.dobYear", 4]] as const;

/** A date of birth in three boxes, each with its own name. `value` is "day/month/year". A whole date typed, pasted or filled in by the
 * browser into any box is spread over all three. */
export function BirthDate({ value, error, onChange, onLeave }: { value: string; error?: Key | false; onChange: (value: string) => void; onLeave?: () => void }) {
  const { t } = useI18n();
  const parts = [...value.split("/"), "", ""].slice(0, 3);
  const type = (i: number, text: string) => {
    const whole = /^\s*(\d{1,4})\s*[/. -]\s*(\d{1,2})\s*[/. -]\s*(\d{1,4})\s*$/.exec(toAsciiDigits(text));
    if (whole) return onChange((whole[1].length === 4 ? [whole[3], whole[2], whole[1]] : whole.slice(1)).join("/"));
    onChange(parts.map((p, n) => (n === i ? text.replace(/\//g, "") : p)).join("/"));
  };
  return (
    <fieldset id="dob" className="field birth-date" aria-describedby="dob-hint dob-error"
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) onLeave?.(); }}>
      <legend>{t("login.dob")}</legend>
      <div className="birth-boxes">
        {PARTS.map(([part, label, size], i) => (
          <div key={part}>
            <label htmlFor={`dob-${part}`}>{t(label)}</label>
            <input id={`dob-${part}`} inputMode="numeric" autoComplete={`bday-${part}`} required size={size} value={parts[i]} aria-invalid={!!error}
                   aria-describedby="dob-hint dob-error" onChange={(e) => type(i, e.target.value)}
                   onPaste={(e) => {
                     const text = e.clipboardData.getData("text");
                     if (/\d\D+\d+\D+\d/.test(toAsciiDigits(text))) { e.preventDefault(); type(i, text); } // the whole date, whatever the box holds
                   }} />
          </div>
        ))}
      </div>
      <span id="dob-hint" className="hint">{t("login.dobHint")}</span>
      <FieldError id="dob-error" error={error} />
    </fieldset>
  );
}
