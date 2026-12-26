import { Mic, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { useI18n, type Lang } from "../i18n/i18n";
import type { Key } from "../i18n/strings";
import { ConfirmDialog } from "./ui";

// Reading aloud and writing by speaking (owner decision 2026-12-26), both with what the browser already has: no library, no service
// of ours, no sound kept.

const SPEECH: Record<Lang, string> = { bn: "bn-BD", en: "en-US" };

/** The words on a page in reading order, one string per line or paragraph; buttons, forms and closed parts are left out. */
export function pageText(root: Element): string[] {
  const lines = new Map<Element, string>();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const parent = n.parentElement;
    if (!parent || parent.closest("button, select, textarea, nav, script, style, [aria-hidden='true'], [hidden], .no-print, details:not([open]) > :not(summary)")) continue;
    const line = parent.closest("h1, h2, h3, h4, p, li, dt, dd, th, td, label, legend, summary") ?? parent;
    lines.set(line, `${lines.get(line) ?? ""}${n.nodeValue}`);
  }
  // short pieces: a browser may stop in the middle of a long one
  return [...lines.values()].flatMap((x) => x.replace(/\s+/g, " ").trim().match(/.{1,180}(?:[।.!?;:,]|\s|$)|.{1,180}/g) ?? []).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
}

/** Only a voice that is on the device: a network voice would send the page to its maker. */
const localVoice = (lang: Lang) => window.speechSynthesis.getVoices().find((v) => v.localService && v.lang.toLowerCase().startsWith(lang));

/** "Listen to this page", at the top of every patient page. It stops when the page changes. */
export function Listen() {
  const { t, lang } = useI18n();
  const { pathname } = useLocation();
  const [on, setOn] = useState(false);
  const [none, setNone] = useState(false);
  const works = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  useEffect(() => {
    if (!works) return;
    window.speechSynthesis.getVoices(); // some browsers load the list only when asked
    return () => { window.speechSynthesis.cancel(); setOn(false); setNone(false); };
  }, [pathname, lang, works]);
  if (!works) return null;
  const start = () => {
    const voice = localVoice(lang);
    const main = document.getElementById("main");
    const lines = main ? pageText(main) : [];
    setNone(!voice);
    if (!voice || !lines.length) return;
    window.speechSynthesis.cancel();
    lines.forEach((line, i) => {
      const say = new SpeechSynthesisUtterance(line);
      say.voice = voice;
      say.lang = voice.lang;
      say.rate = 0.9;
      if (i === lines.length - 1) say.onend = () => setOn(false);
      window.speechSynthesis.speak(say);
    });
    setOn(true);
  };
  return (
    <div className="listen no-print">
      <button type="button" aria-pressed={on} onClick={() => { if (on) { window.speechSynthesis.cancel(); setOn(false); } else start(); }}>
        {on ? <Square size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}{t(on ? "listen.stop" : "listen.start")}</button>
      {none && <p className="notice" role="status">{t("listen.none")}</p>}
    </div>
  );
}

/** The part of the browser's speech recognition used here (not in TypeScript's own types yet). */
interface Recognition {
  lang: string;
  processLocally?: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}
type RecognitionClass = (new () => Recognition) & { available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string> };
const recognition = () => (window as unknown as Record<string, RecognitionClass | undefined>).SpeechRecognition
  ?? (window as unknown as Record<string, RecognitionClass | undefined>).webkitSpeechRecognition;

let agreed = false; // that speech may go to the browser's maker; asked again each time the app is opened

/** Writes what is said into a text field the person then checks. For their own words only: never a medicine's name or a dose, where one
 * misheard word is dangerous. Hidden where the browser cannot do it. */
export function Dictate({ onText }: { onText: (said: string) => void }) {
  const { t, lang } = useI18n();
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"off" | "on" | "say.check" | "say.blocked" | "say.failed">("off");
  const running = useRef<Recognition | null>(null);
  useEffect(() => () => running.current?.abort(), []);
  const Class = recognition();
  if (!Class) return null;
  const listen = (local: boolean) => {
    const r = new Class();
    running.current = r;
    r.lang = SPEECH[lang];
    if (local) r.processLocally = true;
    let end: typeof state = "say.failed"; // nothing was understood
    r.onresult = (e) => {
      const said = Array.from(e.results, (x) => x[0].transcript).join(" ").trim();
      if (said) { onText(said); end = "say.check"; }
    };
    r.onerror = (e) => { end = e.error === "aborted" ? "off" : ["not-allowed", "service-not-allowed", "audio-capture"].includes(e.error) ? "say.blocked" : "say.failed"; };
    r.onend = () => { running.current = null; setState(end); };
    setState("on");
    try {
      r.start();
    } catch {
      setState("say.failed");
    }
  };
  const press = async () => {
    if (state === "on") { running.current?.abort(); return; }
    // on the device itself where the browser can: then nothing leaves and there is nothing to ask
    const local = await Class.available?.({ langs: [SPEECH[lang]], processLocally: true }).catch(() => "") === "available";
    if (local || agreed) listen(local);
    else setAsking(true);
  };
  return (
    <>
      <button type="button" aria-pressed={state === "on"} onClick={press}>
        {state === "on" ? <Square size={18} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}{t(state === "on" ? "say.stop" : "say.start")}</button>
      <span role="status" className={state === "off" ? "sr-only" : "muted say"}>{state === "off" ? "" : t(state === "on" ? "say.listening" : state as Key)}</span>
      <ConfirmDialog open={asking} title={t("say.ask")} confirmLabel={t("say.yes")} danger={false} onCancel={() => setAsking(false)}
                     onConfirm={() => { agreed = true; setAsking(false); listen(false); }}>
        <p>{t("say.where")}</p>
      </ConfirmDialog>
    </>
  );
}
