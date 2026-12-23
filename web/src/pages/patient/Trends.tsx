import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { TimelineEvent, VitalContext, VitalType } from "../../api/types";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge } from "../../components/ui";
import { formatDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

const NUMBER = /^\d+(\.\d+)?$/;
const HEIGHT = 200;
const PAD = { left: 48, right: 16, top: 12, bottom: 28 };

interface Point { event: TimelineEvent; at: number; text: string; values: number[] | null } // null: the result is not a plain number
export interface Trend { key: string; vital: VitalType | null; name: string; context: string; unit: string; points: Point[] }

/** Values that may sit on one line: the same reading, unit and context (or the same lab test name and unit, as written). Nothing is
 * converted, merged or judged. Corrected entries give way to their correction; unverified lab results are left out. */
export function trendsOf(events: TimelineEvent[]): Trend[] {
  const replaced = new Set(events.map((e) => e.supersedes));
  const groups = new Map<string, Trend>();
  for (const event of events) {
    const { payload: p, event_type: type } = event;
    const vital = type === "vital_reading";
    if (replaced.has(event.event_id) || !(vital || (type === "lab_result" && event.verification_status === "document_verified"))) continue;
    const text = (vital ? p.value : p.result) ?? "";
    const name = (vital ? p.vital_type : p.test_name) ?? "";
    if (!text || !name) continue;
    const unit = p.unit ?? "";
    const key = JSON.stringify([type, name.normalize("NFC").toLowerCase().split(/\s+/).join(" "), unit, vital ? p.context : ""]);
    const parts = toAsciiDigits(text).trim().split(p.vital_type === "bp" ? "/" : "\0").map((x) => x.trim());
    const at = Date.parse(p.measured_at ?? event.date);
    const trend = groups.get(key) ?? { key, vital: vital ? (p.vital_type as VitalType) : null, name, context: p.context ?? "", unit, points: [] };
    trend.points.push({ event, at, text, values: parts.every((x) => NUMBER.test(x)) ? parts.map(Number) : null });
    groups.set(key, trend);
  }
  for (const g of groups.values()) g.points.sort((a, b) => a.at - b.at || a.event.recorded_at.localeCompare(b.event.recorded_at));
  return [...groups.values()];
}

/** Three to six round steps that hold every value. */
function ticks(min: number, max: number): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw)!;
  const first = Math.floor(min / step);
  const last = Math.max(Math.ceil(max / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** The line itself. The newest value is written out; pointing at the chart shows another one. Every value is also in the table. */
function Chart({ trend, title }: { trend: Trend; title: string }) {
  const { t, lang } = useI18n();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => setWidth(Math.max(el.clientWidth, 240)));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const points = trend.points.filter((p) => p.values);
  const numbers = points.flatMap((p) => p.values!);
  const steps = ticks(Math.min(...numbers), Math.max(...numbers));
  const [low, high] = [steps[0], steps[steps.length - 1]];
  const [from, to] = [points[0].at, points[points.length - 1].at];
  const x = (at: number) => (to === from ? (PAD.left + width - PAD.right) / 2 : PAD.left + ((at - from) / (to - from)) * (width - PAD.left - PAD.right));
  const y = (v: number) => HEIGHT - PAD.bottom - ((v - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom);
  const shown = points[picked ?? points.length - 1] ?? points[points.length - 1];
  const series: Array<Key | null> = trend.vital === "bp" ? ["vitals.systolic", "vitals.diastolic"] : [null];
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const at = e.clientX - e.currentTarget.getBoundingClientRect().left;
    setPicked(points.reduce((best, p, i) => (Math.abs(x(p.at) - at) < Math.abs(x(points[best].at) - at) ? i : best), 0));
  };
  return (
    <div ref={box} className="trend">
      <p className="trend-now"><strong><bdi>{shown.text} {trend.unit}</bdi></strong> <span className="muted">
        {picked === null && `${t("tr.latest")} · `}{formatDate(new Date(shown.at).toISOString(), lang)}</span></p>
      {series.length > 1 && (
        <ul className="trend-legend">{series.map((s, i) => <li key={s}><i className={`trend-key s${i + 1}`} aria-hidden="true" />{t(s!)}</li>)}</ul>
      )}
      <svg width={width} height={HEIGHT} role="img" aria-label={t("tr.chartLabel", { name: title, n: formatNumber(points.length, lang) })}
           onPointerMove={point} onPointerDown={point} onPointerLeave={() => setPicked(null)}>
        {steps.map((v) => (
          <g key={v}><line className="trend-grid" x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} />
            <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end">{v}</text></g>
        ))}
        <text x={PAD.left} y={HEIGHT - 6}>{formatDate(new Date(from).toISOString(), lang)}</text>
        <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end">{formatDate(new Date(to).toISOString(), lang)}</text>
        {picked !== null && <line className="trend-cross" x1={x(shown.at)} x2={x(shown.at)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {series.map((_, i) => (
          <g key={i} className={`s${i + 1}`}>
            <polyline points={points.map((p) => `${x(p.at)},${y(p.values![i])}`).join(" ")} />
            {/* a circle and a square: the two lines never differ by colour alone */}
            {points.map((p) => (i === 0 ? <circle key={p.event.event_id} cx={x(p.at)} cy={y(p.values![i])} r={5} />
              : <rect key={p.event.event_id} x={x(p.at) - 5} y={y(p.values![i]) - 5} width={10} height={10} />))}
          </g>
        ))}
      </svg>
    </div>
  );
}

function TrendCard({ trend }: { trend: Trend }) {
  const { t, lang } = useI18n();
  const name = trend.vital ? `${t(`vitals.${trend.vital}`)}${trend.context ? ` · ${t(`vitals.ctx.${trend.context as VitalContext}`)}` : ""}` : trend.name;
  const title = `${name} (${trend.unit || t("tr.noUnit")})`;
  const words = trend.points.filter((p) => !p.values).length;
  return (
    <article className="card section" aria-label={title}>
      <h3><bdi>{title}</bdi></h3>
      <Chart trend={trend} title={title} />
      {words > 0 && <p className="muted">{t("tr.notNumbers", { n: formatNumber(words, lang) })}</p>}
      <details>
        <summary>{t("tr.table")}</summary>
        <div className="table-wrap" tabIndex={0} role="region" aria-label={title}>
          <table>
            <thead><tr><th scope="col">{t("tr.date")}</th><th scope="col">{t("tr.value")}</th><th scope="col">{t("tr.source")}</th></tr></thead>
            <tbody>
              {[...trend.points].reverse().map((p) => (
                <tr key={p.event.event_id}><td>{formatDate(new Date(p.at).toISOString(), lang)}</td><td><bdi>{p.text} {trend.unit}</bdi></td>
                  <td><ProvenanceBadge value={markOf(p.event)} chw={byChw(p.event)} /></td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </article>
  );
}

/** The record's own numbers over time, for the patient and for a doctor whose consent covers the timeline (the same audited read).
 * Home readings and lab results stay apart. No range, colour or word here says whether a value is good. */
export function TrendsView({ patientId }: { patientId: string }) {
  const { t } = useI18n();
  const { api } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${patientId}/timeline`), [patientId]);
  if (events.loading) return <Loading lines={3} />;
  if (events.error) return <ErrorNote error={events.error} onRetry={events.reload} />;
  const all = trendsOf(events.data ?? []);
  const drawn = all.filter((g) => g.points.filter((p) => p.values).length > 1);
  const parts: Array<[string, Key, Trend[]]> = [["tr-home", "tr.home", drawn.filter((g) => g.vital)], ["tr-labs", "tr.labs", drawn.filter((g) => !g.vital)]];
  return (
    <>
      <p className="notice">{t("tr.intro")}</p>
      {parts.map(([id, title, trends]) => (
        <section key={id} className="section" aria-labelledby={id}>
          <h2 id={id}>{t(title)}</h2>
          {trends.length === 0 ? <p className="muted">{t("tr.none")}</p> : trends.map((g) => <TrendCard key={g.key} trend={g} />)}
        </section>
      ))}
    </>
  );
}

export function Trends() {
  const { t } = useI18n();
  const { claims } = useSession();
  return <><h1>{t("tr.title")}</h1><TrendsView patientId={claims?.sub ?? ""} /></>;
}
