// Bangla: Hind Siliguri, Bengali subset only (Latin comes from Atkinson Hyperlegible); all self-hosted from node_modules. Two weights: the
// browser uses 700 for 600. scripts/prerender.mjs preloads what the first view needs.
import "@fontsource/hind-siliguri/bengali-400.css";
import "@fontsource/hind-siliguri/bengali-700.css";
import "@fontsource/baloo-da-2/bengali-700.css"; // headings
import "@fontsource/atkinson-hyperlegible/latin-400.css";
import "@fontsource/atkinson-hyperlegible/latin-700.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { AppRoutes } from "./App";
import { defaultTransport } from "./api";
import { SessionProvider } from "./session";
import { I18nProvider } from "./i18n/i18n";
import { ThemeProvider } from "./theme";

// A page's file that is gone after a new release: load the page again, which brings the new names. Once a minute at most: a second failure
// is something else, and then the error page says so (pages/Problem.tsx).
window.addEventListener("vite:preloadError", () => {
  if (!navigator.onLine) return; // then a reload would only lose the app
  try {
    if (Date.now() - Number(sessionStorage.getItem("swasthyoid.reloaded")) < 60_000) return;
    sessionStorage.setItem("swasthyoid.reloaded", String(Date.now()));
  } catch {
    return; // nothing can be remembered here, so it could go round for ever
  }
  window.location.reload();
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <SessionProvider transport={defaultTransport()}>
          <BrowserRouter><AppRoutes /></BrowserRouter>
        </SessionProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);
