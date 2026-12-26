import { fireEvent, render, waitFor } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter } from "react-router";
import { AppRoutes } from "./App";
import { createClient, type Transport } from "./api/client";
import { MOCK_ADMIN_ID, MOCK_CAREGIVER_ID, MOCK_CODE, MOCK_DOCTOR_ID, MOCK_PATIENT_ID, MOCK_REVIEWER_ID, MOCK_VERIFIER_ID, mockTransport } from "./api/mock";
import { I18nProvider, type Lang } from "./i18n/i18n";
import { readClaims, SessionProvider } from "./session";
import { ThemeProvider } from "./theme";

// UX-3a: portal pages load on demand in the app; tests load them up front so a slow first import never looks like a
// missing element
await Promise.all([import("./pages/doctor/doctor"), import("./pages/doctor/Other"), import("./pages/doctor/Patients"), import("./pages/doctor/Appointments"),
  import("./pages/doctor/Workspace"), import("./pages/verifier/Verifier"), import("./pages/console/console"),
  import("./pages/console/Admin"), import("./pages/console/Reviewer"), import("./pages/SecondFactor")]);

const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "");
export const PATIENT_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: MOCK_PATIENT_ID, role: "patient" })}.test`;
export const DOCTOR_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: MOCK_DOCTOR_ID, role: "doctor" })}.test`;
export const PENDING_DOCTOR_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: "55555555-5555-4555-8555-555555555555", role: "doctor" })}.test`;
export const REVIEWER_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: MOCK_REVIEWER_ID, role: "clinical_reviewer" })}.test`;
export const ADMIN_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: MOCK_ADMIN_ID, role: "admin" })}.test`;
export const VERIFIER_TOKEN =`${b64({ alg: "none" })}.${b64({ sub: MOCK_VERIFIER_ID, role: "verifier" })}.test`;
// another person account (role patient) that has asked to care for the mock patient
export const CAREGIVER_TOKEN = `${b64({ alg: "none" })}.${b64({ sub: MOCK_CAREGIVER_ID, role: "patient" })}.test`;

/** The staff's second step on screen: the code of the mock's authenticator app. */
export async function secondStep() {
  const box = await waitFor(() => {
    const found = document.getElementById("second-code");
    if (!found) throw new Error("the second step is not on screen");
    return found;
  });
  fireEvent.change(box, { target: { value: MOCK_CODE } });
  fireEvent.submit(box.closest("form")!);
}

/** The same without a screen: the token of a staff session that has given its second step, or set it up the first time. */
export async function fullToken(transport: Transport, { access_token }: { access_token: string }): Promise<string> {
  const step = readClaims(access_token)!.second_factor === "enrol" ? "confirm" : "verify";
  return (await createClient(transport, () => access_token).request<{ access_token: string }>("POST", `/auth/2fa/${step}`, { body: { code: MOCK_CODE } })).access_token;
}

/** A browser where someone of this kind signed in before, as after a reload: the app then asks the server for the session. */
export function cameBefore(account: "patient" | "staff") {
  localStorage.setItem("swasthyoid.device", "test-device");
  localStorage.setItem("swasthyoid.session.patient", account === "patient" ? "1" : "0");
  localStorage.setItem("swasthyoid.session.staff", account === "staff" ? "1" : "0");
}

/** The whole app at `path`, on a fresh synthetic mock (or the transport given), optionally signed in as the mock patient. */
export function renderApp(path: string, { lang = "bn", signedIn = false, token, transport }:
  { lang?: Lang; signedIn?: boolean; token?: string; transport?: Transport } = {}) {
  if (token || signedIn) cameBefore(!token || token === PATIENT_TOKEN || token === CAREGIVER_TOKEN ? "patient" : "staff");
  return render(
    <ThemeProvider>
      <I18nProvider initial={lang}>
        <SessionProvider transport={transport ?? mockTransport()} initialToken={token ?? (signedIn ? PATIENT_TOKEN : null)}>
          <MemoryRouter initialEntries={[path]}><AppRoutes /></MemoryRouter>
        </SessionProvider>
      </I18nProvider>
    </ThemeProvider>,
  );
}

/** axe violations, minus colour contrast (jsdom cannot compute colour; the palette was checked by calculation). */
export async function axeViolations(container: Element) {
  const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
  return result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`);
}
