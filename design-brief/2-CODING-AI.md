# SwasthyoID redesign: brief for the coding AI

Put the chosen design into this repository. Read `CLAUDE.md`, then `design-brief/1-DESIGN-AI.md` (the product, the rules, the pages).
The owner gives you the result of its steps 1 to 4: tokens, components and pages. If that is missing, ask for it. Do not invent a design.

## 1. The front end today

- `web/`: React 19, React Router 8, TypeScript, Vite. Plain CSS, no Tailwind and no component library. Icons: `lucide-react`.
- The same app has a mock server in the browser, so no backend is needed to work on the design.

| File | What it is |
|---|---|
| `web/src/styles/tokens.css` | Every colour, font, space, radius and shadow, for light and dark. **Start here** |
| `web/src/styles/base.css` | All component and page styles (about 640 lines). They read the tokens |
| `web/src/shells/Shells.tsx` | Top bar, patient bottom bar, staff side menu, emergency link |
| `web/src/components/ui.tsx` | Badge, status chip, dialog, section, loading, error, emergency card |
| `web/src/components/` | Language and theme controls, command menu, signed-in devices |
| `web/src/App.tsx` | All routes |
| `web/src/pages/Landing.tsx` | Landing page |
| `web/src/pages/patient/`, `doctor/`, `verifier/`, `console/` | The pages |
| `web/src/i18n/strings.ts` | All wording, Bangla and English |
| `web/src/theme.tsx` | Light, dark, device. The default today is dark |

Two places hold the dark colours in `tokens.css` (the device setting and the chosen theme). Change both. The graph colours are at the
end of `base.css` (`.trend`), and are also written for each theme.

## 2. Commands (from the repository root)

```powershell
npm --prefix web run dev
npm --prefix web run typecheck
npm --prefix web test
npm --prefix web run build
```

`dev` opens on http://localhost:5173 with made-up data. The sign-in numbers and the demo code are in `web/src/api/mockConstants.ts`.

## 3. Do not touch

- `swasthyoid/` (the server), `web/src/api/`, `web/src/session.tsx`, `web/src/save.ts`: a redesign needs no change there.
- What a page does: requests, checks, confirmations, order of steps. Move and restyle, but lose nothing.
- Medical wording, and the `[REVIEWER-PENDING]` marks.
- `web/scripts/prerender.mjs`: its small script is pinned by a hash in three server files. Changing one letter blocks the page.
- Never commit `.claude/`, the two `.docx` files in the root, `data/` or `eval-cases/`.

## 4. Rules in the code

1. **Colours only from tokens.** No hex values in pages. Every text pair at least 4.5:1 in light and dark. No test checks this for you
   (the test browser cannot compute colours), so measure it.
2. **Nothing from outside.** The security policy allows only the app's own fonts, images and scripts. Install a font as an
   `@fontsource/...` package and import it in `web/src/main.tsx`. Save illustrations as SVG in the repository.
3. **New packages:** ask the owner first, except the chosen font.
4. **New wording** goes in `strings.ts` in both languages, and as a row in `docs/BANGLA_COPY_REVIEW.md`. No text directly in pages.
5. **The emergency link** stays a plain `<a href="tel:999">`, so it works when the server is down.
6. **Checked, own word, waiting:** always icon and words, through `ProvenanceBadge` and `StatusChip`.
7. **Print:** the health summary prints on white paper. Check it after changing `base.css`.
8. **The brand colour** is also in `web/index.html` (`theme-color`), `web/public/manifest.webmanifest` and `web/public/favicon.svg`.

## 5. Tests

There are 383 front-end tests. They find things by role and by visible Bangla or English text, and most page tests run an accessibility check.
A restyle should break almost none. If one breaks:

- Fix the page when the test shows something was lost (a label, a heading, a button, a warning).
- Change the test only when the design moved something on purpose, and say which test and why. **Never delete or weaken a test to pass.**
- These hooks are used by tests, so keep them or change both sides: `header a.brand`, `.viewer-page`, `.viewer-frame`, `.viewer-box`,
  `.reviewer-pending`, `.item-attrs > div`, `.auth-steps`, `.trend svg`, `.print-only`, `.chip`, `.field`, `.result`. Tests also rely on lists being
  `li` and on parts of a page being `section`.

## 6. Order of work

Work on a new branch. After each step, run the type check and all tests, look at the result in a browser, and stop for the owner's OK.

1. **Tokens, fonts and base components.** The whole site changes at once. Nothing moves yet.
2. **Frame:** top bar, bottom bar, side menu, emergency link. On a 375 x 812 phone the page title should start above 140 px (today 223 px).
3. **Patient:** Home, Timeline, More, then Consent, Check a paper, then the other pages.
4. **Landing and sign-in.**
5. **Doctor**, then health worker, then reviewer and admin.
6. **Final check.**

## 7. Done means

- Every route in `web/src/App.tsx` was opened in light and dark, at 320, 375, 768 and 1280 px, in Bangla and English. No sideways scrolling, no
  cut vowel signs.
- Every item in section 7 of the design brief can still be reached. List old place and new place.
- Keyboard only: menu, dialogs and forms work, and focus is visible.
- Type check, all tests and the build pass. Give the real numbers.
- The decision is written in `docs/DECISIONS.md`.
- Commit, push, pull request and deploy only when the owner asks. The website goes live by itself after a merge to `main`. The server
  needs no deploy for a redesign.
