import { ArrowLeft, ArrowRight, Check, CheckCircle2, EyeOff, Info, RotateCcw, Stethoscope, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { LanguageToggle, SkipLink, ThemeSelect, usePageTitle } from "../components/Controls";
import { BoatMark } from "../components/River";
import { ProvenanceBadge, StatusChip, type Mark } from "../components/ui";
import { DEMO, type DemoWords } from "../content/demo";
import { localDigits, useI18n } from "../i18n/i18n";

const STEPS = ["photo", "check", "timeline", "consent", "doctor", "summary"] as const;
type Step = (typeof STEPS)[number];

function Entry({ kind, name, date, mark }: { kind: string; name: string; date: string; mark: Mark }) {
  return (
    <li className={mark === "patient_reported" ? "reported" : undefined}>
      <span className="tl-category">{kind} · {date}</span><strong>{name}</strong><ProvenanceBadge value={mark} />
    </li>
  );
}

/** /demo: the way of one paper from the patient's photo to the doctor's page, with made-up content from content/demo.ts. It asks the server
 * for nothing and keeps nothing; the step is in the address, so Back works. */
export function Demo() {
  const { lang, t } = useI18n();
  const w: DemoWords = DEMO[lang];
  usePageTitle(t("demo.title"));
  const [params, setParams] = useSearchParams();
  const at = Math.max(0, STEPS.indexOf(params.get("step") as Step));
  const step = STEPS[at];
  const [fixed, setFixed] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return; // not on arrival
    shown.current = step;
    heading.current?.focus();
  }, [step]);
  const go = (to: Step) => setParams({ step: to });
  const doctor = at >= STEPS.indexOf("doctor");

  const paper = (
    <figure className="demo-paper" role="img" aria-label={w.photoAlt}>
      <strong>{w.clinic}</strong><span>{w.date}</span>
      <span>{localDigits("1", lang)}. {w.medA}</span><span>{localDigits("2", lang)}. <s aria-hidden="true">~~~~~</s></span><span>{w.followUp}</span>
    </figure>
  );
  const timeline = (withReading: boolean) => (
    <ol className="preview-rail">
      {withReading && <Entry kind={t("tl.vital_reading")} name={w.pressure} date={w.pressureDate} mark="patient_reported" />}
      <Entry kind={t("tl.medication")} name={w.medA} date={w.date} mark="patient" />
      {fixed && <Entry kind={t("tl.medication")} name={w.medB} date={w.date} mark="patient" />}
      <Entry kind={t("tl.lab_result")} name={w.test} date={w.testDate} mark="staff" />
    </ol>
  );
  const closed = <><p className="notice"><EyeOff size={18} aria-hidden="true" /> {w.closed}</p>
    <div className="actions"><button type="button" className="btn-primary" onClick={() => go("consent")}>{w.toConsent}</button></div></>;
  const lines: Array<[string, string]> = [[w.line1, w.source1], ...(fixed ? [[w.line2, w.source1] as [string, string]] : []), [w.line3, w.source3]];

  const SCREEN: Record<Step, ReactNode> = {
    photo: <>{paper}<div className="preview-row"><span>{t("doc.prescription")}</span><StatusChip status="needs_review" /></div></>,
    check: <>
      <dl className="demo-read">
        <div><dt>{w.readDate}</dt><dd>{w.date}</dd></div>
        <div><dt>{w.read1}</dt><dd>{w.medA}</dd></div>
        <div><dt>{w.read2}</dt><dd>{fixed ? w.medB : <mark>{w.unclear}</mark>}</dd></div>
      </dl>
      <div role="status">{fixed && <p className="ok-note"><CheckCircle2 size={18} aria-hidden="true" /> {w.fixed}</p>}</div>
      {!fixed && <><p>{w.onPaper}</p><div className="actions"><button type="button" className="btn-primary" onClick={() => setFixed(true)}>{w.fix}</button></div></>}
    </>,
    timeline: <>{timeline(true)}{!fixed && <p className="notice"><Info size={18} aria-hidden="true" /> {w.waiting}</p>}</>,
    consent: <>
      <p><Stethoscope size={18} aria-hidden="true" /> <strong>{w.doctorName}</strong> · {w.until}</p>
      <ul className="checks">
        <li><Check size={18} aria-hidden="true" /><span>{w.part1}</span></li>
        <li><Check size={18} aria-hidden="true" /><span>{w.part2}</span></li>
        <li><EyeOff size={18} aria-hidden="true" /><span>{w.part3}</span></li>
      </ul>
      <p role="status">{allowed ? w.allowed : w.notAllowed}</p>
      <div className="actions"><button type="button" className={allowed ? "btn-stop" : "btn-primary"} onClick={() => setAllowed(!allowed)}>{allowed ? w.revoke : w.allow}</button></div>
    </>,
    doctor: allowed ? <><p><UserRound size={18} aria-hidden="true" /> <strong>{w.patientName}</strong> · {w.until}</p>{timeline(false)}
      <p className="notice"><EyeOff size={18} aria-hidden="true" /> {w.hidden}</p></> : closed,
    summary: allowed ? <>
      <ul className="demo-lines">{lines.map(([line, source]) => <li key={line}>{line}<span className="muted">{w.source} {source}</span></li>)}</ul>
      <p className="notice"><Info size={18} aria-hidden="true" /> {w.seen}</p>
    </> : closed,
  };

  return (
    <div className="shell" data-portal="patient">
      <SkipLink />
      <header className="topbar">
        <Link className="brand" to="/"><BoatMark />{t("app.name")}</Link>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <p className="demo-banner" role="note"><Info size={18} aria-hidden="true" /> {w.banner}</p>
      <main id="main" className="content demo" tabIndex={-1}>
        <h1>{w.title}</h1>
        <p className="muted">{w.lead}</p>
        <nav aria-label={w.steps}>
          <ol className="demo-steps">
            {STEPS.map((name, i) => <li key={name}><button type="button" className="btn" aria-current={i === at ? "step" : undefined} onClick={() => go(name)}>{w[name]}</button></li>)}
          </ol>
        </nav>
        <section className="card" aria-labelledby="demo-step">
          <span className="chip">{doctor ? <Stethoscope size={14} aria-hidden="true" /> : <UserRound size={14} aria-hidden="true" />}{doctor ? w.asDoctor : w.asPatient}</span>
          <h2 id="demo-step" ref={heading} tabIndex={-1}>{w[step]}</h2>
          <p>{w[`${step}Text`]}</p>
          {SCREEN[step]}
        </section>
        <div className="actions">
          {at > 0 && <button type="button" onClick={() => go(STEPS[at - 1])}><ArrowLeft size={18} aria-hidden="true" />{w.back}</button>}
          {at < STEPS.length - 1 && <button type="button" className="btn-primary" onClick={() => go(STEPS[at + 1])}>{w.next}<ArrowRight size={18} aria-hidden="true" /></button>}
        </div>
        {at === STEPS.length - 1 && <>
          <p>{w.end}</p>
          <div className="actions">
            <Link className="btn btn-primary" to="/patient/register">{w.create}</Link>
            <button type="button" onClick={() => { setFixed(false); setAllowed(false); go("photo"); }}><RotateCcw size={18} aria-hidden="true" />{w.again}</button>
          </div>
        </>}
      </main>
    </div>
  );
}
