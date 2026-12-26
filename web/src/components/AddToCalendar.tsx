import { CalendarPlus } from "lucide-react";
import { formatDate, useI18n } from "../i18n/i18n";
import { saveFile } from "../save";

/** One all-day entry with an alert at 9 in the morning the day before. The same date always has the same UID, so adding it twice does
 * not make two entries. */
export const followUpFile = (date: string, title: string, now = new Date()) => [
  "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SwasthyoID//Follow-up//EN", "BEGIN:VEVENT",
  `UID:follow-up-${date}@swasthyoid`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
  `DTSTART;VALUE=DATE:${date.replaceAll("-", "")}`, `SUMMARY:${title}`,
  "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:-PT15H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");

/** One entry per clock time, every day from today, with an alert at that time on the phone's own clock. It has no end: when a written
 * duration is over is the clinical reviewer's to say. */
export const dailyFile = (id: string, times: string[], title: string, now = new Date()) => {
  const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SwasthyoID//Reminder//EN", ...times.map((x) => x.replace(":", "")).flatMap((x) => [
    "BEGIN:VEVENT", `UID:${id}-${x}@swasthyoid`, `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d{3}/g, "")}`,
    `DTSTART:${day}T${x}00`, "DURATION:PT5M", "RRULE:FREQ=DAILY", `SUMMARY:${title}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n");
};

/** One booked time, with an alert an hour before. The same appointment keeps its UID. */
export const appointmentFile = (id: string, start: string, end: string, title: string, now = new Date()) => {
  const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, "");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//SwasthyoID//Appointment//EN", "BEGIN:VEVENT",
    `UID:${id}@swasthyoid`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(new Date(start))}`, `DTEND:${utc(new Date(end))}`, `SUMMARY:${title}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
};

/** Saves a written follow-up date as a calendar file; the phone does the reminding. A calendar is often synced and shown on a lock
 * screen, so the file holds the date only: no name, doctor, illness or medicine. `date` is YYYY-MM-DD. */
export function AddToCalendar({ date }: { date: string }) {
  const { t, lang } = useI18n();
  const save = () => saveFile(`follow-up-${date}.ics`, "text/calendar", followUpFile(date, t("cal.event")));
  return (
    <div className="no-print">
      <button type="button" onClick={save} aria-label={t("cal.addDate", { date: formatDate(date, lang) })}>
        <CalendarPlus size={18} aria-hidden="true" />{t("cal.add")}</button>
      <p className="muted">{t("cal.hint")}</p>
    </div>
  );
}
