// The build renders the landing page to HTML in each language, so `/`, `/bn` and `/en` paint before the JS arrives. The client still renders
// from scratch with createRoot; this is only the first paint. No session and no patient data. scripts/prerender.mjs writes the files.
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { Transport } from "./api/client";
import { I18nProvider, type Lang } from "./i18n/i18n";
import { Landing } from "./pages/Landing";
import { SessionProvider } from "./session";
import { ThemeProvider } from "./theme";

export { bn, en } from "./i18n/strings.public";

const offline: Transport = () => Promise.reject(new Error("no network while pre-rendering"));

export function render(lang: Lang): string {
  return renderToString(
    <ThemeProvider><I18nProvider initial={lang}><SessionProvider transport={offline}>
      <MemoryRouter initialEntries={["/"]}><Landing /></MemoryRouter>
    </SessionProvider></I18nProvider></ThemeProvider>);
}
