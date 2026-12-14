import { HeartPulse } from "lucide-react";
import { Component, type ReactNode } from "react";
import { LanguageToggle, ThemeSelect } from "../components/Controls";
import { useI18n } from "../i18n/i18n";
import type { Key } from "../i18n/strings";

/** A page for when there is no page: plain links, so it also works when the app itself has failed. */
function Problem({ title, body, children }: { title: Key; body: Key; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="shell" data-portal="patient">
      <header className="topbar">
        <a className="brand" href="/"><HeartPulse size={22} aria-hidden="true" />{t("app.name")}</a>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content">
        <h1>{t(title)}</h1>
        <p>{t(body)}</p>
        <div className="actions">
          {children}
          <a className="btn" href="/">{t("problem.home")}</a>
          <a className="btn btn-emergency" href="tel:999">{t("emergency.call")}</a>
        </div>
      </main>
    </div>
  );
}

export const NotFound = () => <Problem title="notFound.title" body="notFound.body" />;

function Crashed() {
  const { t } = useI18n();
  return (
    <Problem title="crash.title" body="crash.body">
      <button type="button" className="btn-primary" onClick={() => window.location.reload()}>{t("crash.reload")}</button>
    </Problem>
  );
}

/** A page that throws, or a page file that no longer loads after a new release, shows this instead of a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Crashed /> : this.props.children;
  }
}
