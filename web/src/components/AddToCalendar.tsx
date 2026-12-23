import { CalendarPlus } from "lucide-react";
import { formatDate, useI18n } from "../i18n/i18n";

/** One all-day entry with an alert at 9 in the morning the day before. The same date always has the same UID, so adding it twice does
 * not make two entries. */
export const followUpFile = (date: string, title: string, now = new Date()) => [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SwasthyoID//Follow-up//EN", "BEGIN:VEVENT",
  `UID:follow-up-${date}@swasthyoid`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
  `DTSTART;VALUE=DATE:${date.replaceAll("-", "")}`, `SUMMARY:${title}`,
  "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");

/** Saves a written follow-up date as a calendar file; the phone does the reminding. A calendar is often synced and shown on a lock
 * screen, so the file holds the date only: no name, doctor, illness or medicine. `date` is YYYY-MM-DD. */
export function AddToCalendar({ date }: { date: string }) {
  const { t, lang } = useI18n();
  const save = () => {
    const url = URL.createObjectURL(new Blob([followUpFile(date, t("cal.event"))], { type: "text/calendar" }));
    Object.assign(document.createElement("a"), { href: url, download: `follow-up-${date}.ics` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="no-print">
      <button type="button" onClick={save} aria-label={t("cal.addDate", { date: formatDate(date, lang) })}>
        <CalendarPlus size={18} aria-hidden="true" />{t("cal.add")}</button>
      <p className="muted">{t("cal.hint")}</p>
    </div>
  );
}
