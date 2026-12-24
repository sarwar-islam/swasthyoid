/** The drawings of "নদী ও মাটি". Decoration only: every colour is a token, and nothing here says anything the words do not. */

/** A boat folded from a sheet of paper: a paper on its way. */
function Boat({ x = 0, y = 0, scale = 1 }: { x?: number; y?: number; scale?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`} stroke="var(--draw)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
      <path d="M0-58-31-7 0 7z" fill="var(--boat)" /><path d="M0-58 31-7 0 7z" fill="var(--boat-2)" />
      <path d="M-70-20 0 7 70-20 40 27h-80z" fill="var(--boat)" /><path d="M0 7 70-20 40 27H8z" fill="var(--boat-2)" stroke="none" />
      <path d="M-70-20 0 7 70-20 40 27h-80z" fill="none" />
      <path d="M-43 1l26 10M-40 9l30 11.5M-14-14l8-13M-17-8l11-18" fill="none" stroke="var(--river)" strokeWidth="2.2" />
    </g>
  );
}

export function BoatMark({ width = 32, className }: { width?: number; className?: string }) {
  return <svg className={className} width={width} height={Math.round(width * 0.72)} viewBox="-74 -62 148 96" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><Boat /></svg>;
}

const wave = (x: number, y: number, w: number) =>
  <path key={`${x}-${y}`} d={`M${x} ${y}q${w / 4}-7 ${w / 2} 0t${w / 2} 0`} fill="none" stroke="var(--river-light)" strokeWidth="2.6" strokeLinecap="round" />;

/** Kash grass on the bank. */
const kash = (x: number, y: number, h: number, lean: number) => (
  <g key={x}>
    <path d={`M${x} ${y}q${lean / 3} ${-h / 2} ${lean} ${-h}`} fill="none" stroke="var(--fold)" strokeWidth="2.6" />
    <path d={`M${x + lean * 0.62} ${y - h * 0.64}q${lean * 0.1 - 9} ${-h * 0.3} ${lean * 0.75} ${-h * 0.56}q10 ${h * 0.24} ${-lean * 0.75 + 5} ${h * 0.56}z`}
          fill="var(--boat)" stroke="var(--fold)" strokeWidth="1.5" />
  </g>
);

/** The river with the paper boat. Drawn 1100 wide around its middle: a phone sees the middle 375, a desktop all of it. */
export function Scene() {
  return (
    <svg viewBox="0 0 1100 240" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <circle cx="640" cy="66" r="21" fill="var(--boat)" />
      <path d="M0 96q70-34 150-16t130-2q60-22 128 1t92-7q58-21 108-1t100-3q70-26 150 4t242-4v80H0z" fill="var(--far)" />
      <path d="M0 116q130-26 262-10t250-3 225-7q160-10 363 14v40H0z" fill="var(--bank)" />
      <path d="M0 126q180-14 362-2t188 0 188-2q180-10 362 6v118H0z" fill="var(--river)" />
      {[wave(384, 150, 54), wave(646, 143, 60), wave(590, 178, 44), wave(402, 184, 70), wave(60, 158, 60), wave(190, 190, 74), wave(280, 152, 40), wave(800, 160, 64), wave(930, 186, 50), wave(1010, 150, 44)]}
      <path d="M468 172q54 12 118 0" fill="none" stroke="var(--river-light)" strokeWidth="3" strokeLinecap="round" />
      <Boat x={528} y={137} scale={1.12} />
      <path d="M648 240q22-44 89-50 60 4 100 50z" fill="var(--bank)" />
      {[kash(680, 214, 82, -15), kash(698, 208, 100, 7), kash(717, 206, 78, 20)]}
      <path d="M0 240v-44q70 2 104 44z" fill="var(--bank)" />
      {[kash(18, 210, 84, 10), kash(42, 214, 66, 20)]}
    </svg>
  );
}

const BEND = "c-22 40-22 70 0 100c22 40 22 70 0 100";
/** The water behind the timeline: one bend of 200 px, repeated for as long as the list is. */
export function Water() {
  return (
    <svg className="tl-water" aria-hidden="true">
      <pattern id="tl-water" width="76" height="200" patternUnits="userSpaceOnUse">
        <g fill="none">
          <path d={`M38-200${BEND}${BEND}${BEND}`} stroke="var(--bank)" strokeWidth="44" />
          <path d={`M38-200${BEND}${BEND}${BEND}`} stroke="var(--river)" strokeWidth="30" />
          <path d={`M38-200${BEND}${BEND}${BEND}`} stroke="var(--river-light)" strokeWidth="2.5" pathLength="600" strokeDasharray="22 28" strokeLinecap="round" />
        </g>
      </pattern>
      <rect width="100%" height="100%" fill="url(#tl-water)" />
    </svg>
  );
}

/** The same river lying down, behind the doctor's row of dates. */
export function FlowWater() {
  const d = "M0 24q84-20 168 0t168 0 168 0 168 0 168 0 168 0 168 0 168 0 168 0 168 0 168 0 168 0";
  return (
    <svg className="flow-water" viewBox="0 0 1000 60" preserveAspectRatio="xMinYMin slice" aria-hidden="true">
      <g fill="none"><path d={d} stroke="var(--bank)" strokeWidth="32" /><path d={d} stroke="var(--river)" strokeWidth="21" />
        <path d={d} stroke="var(--river-light)" strokeWidth="2.5" strokeDasharray="26 34" strokeLinecap="round" /></g>
    </svg>
  );
}

/** Permission: a bamboo bridge between the patient's bank and the doctor's. With nobody on it, the far bank is empty. */
export function Bridge({ open }: { open: boolean }) {
  return (
    <svg className="bridge" viewBox="0 0 375 186" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <rect x="-600" y="-100" width="1600" height="286" fill="var(--sky)" />
      <path d="M-600 100h600q90-16 188-4t187-6h625v96H-600z" fill="var(--river)" />
      {[wave(136, 142, 46), wave(196, 158, 52), wave(150, 122, 40)]}
      <path d="M-600 86h600q62-14 104 8 12 10-4 26-20 16-30 66H-600zM975 82H375q-66-10-102 14-10 10 6 24 20 16 28 66h668z" fill="var(--bank)" />
      {open && (
        <g fill="none" stroke="var(--pole)" strokeLinecap="round">
          <path d="M84 97q104-34 206 0" strokeWidth="13" /><path d="M84 97q104-34 206 0" stroke="var(--deck)" strokeWidth="8" />
          <path d="M86 66q101-32 202 0" strokeWidth="3.5" />
          <path d="M96 60 118 130M122 56 96 130M160 48l22 84M188 47l-26 86M228 53l24 78M256 57l-28 74M100 62v32M140 53v32M187 48v32M234 54v32M274 62v32" strokeWidth="3.5" />
        </g>
      )}
      <g fill="none" stroke="var(--accent)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="46" cy="58" r="31" fill="var(--surface)" stroke="var(--pole)" />
        <circle cx="46" cy="50" r="7" /><path d="M32 74a14 14 0 0 1 28 0" />
        {open && <><circle cx="329" cy="56" r="31" fill="var(--surface)" stroke="var(--pole)" />
          <path d="M319 42h-4v11a9 9 0 0 0 18 0V42h-4M324 62v4a8 8 0 0 0 16 0v-5" /><circle cx="340" cy="58" r="3" /></>}
      </g>
    </svg>
  );
}

/** A photographed paper still to be compared. */
export function PaperThumb() {
  return (
    <svg width="82" height="100" viewBox="0 0 82 100" aria-hidden="true">
      <path d="M10 16 66 8l9 78-56 8z" fill="var(--sand)" stroke="var(--line)" strokeWidth="2" />
      <g stroke="var(--draw)" strokeWidth="2.4" strokeLinejoin="round"><path d="M5 5h48l17 17v72H5z" fill="var(--boat)" /><path d="M53 5v17h17" fill="var(--boat-2)" /></g>
      <path d="M15 23h24M15 35h40M15 46h32M15 57h42M15 68h22" stroke="var(--river)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="78" r="13" fill="var(--warn-line)" /><path d="M56 71v8l5 3" fill="none" stroke="var(--draw)" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

/** A phone taking a picture of a paper. */
export function PhonePaper() {
  return (
    <svg width="70" height="64" viewBox="0 0 70 64" aria-hidden="true">
      <g stroke="var(--draw)" strokeWidth="2.4" strokeLinejoin="round"><path d="M20 6h30l9 52H11z" fill="var(--boat)" transform="rotate(-9 35 32)" />
        <rect x="20" y="8" width="30" height="50" rx="6" fill="var(--accent)" /></g>
      <rect x="25" y="14" width="20" height="30" rx="2" fill="var(--boat)" />
      <path d="M28.5 21h13M28.5 27h10M28.5 33h13" stroke="var(--river)" strokeWidth="2.2" strokeLinecap="round" /><circle cx="35" cy="51" r="3" fill="var(--on-fill)" />
    </svg>
  );
}
