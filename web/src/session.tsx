import { createContext, lazy, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation } from "react-router";
import { CSRF_HEADER, createClient, type Client, type Transport } from "./api/client";
import type { TokenPair } from "./api/types";
import { ConfirmDialog, Loading } from "./components/ui";
import { useI18n } from "./i18n/i18n";
import { forget } from "./offline";
import { dropPush } from "./push";

const SecondFactor = lazy(() => Promise.all([import("./pages/SecondFactor"), import("./i18n/all")]).then(([m]) => m)); // staff only

export interface Claims {
  sub: string;
  role: string;
  guardian?: string; // set while a guardian has a dependent's record open: then `sub` is the dependent and this the person signed in
  second_factor?: "enrol" | "verify"; // a staff session that has only given the password: what it still owes
}

/** The token's claims for routing and display only. The server checks every request; nothing here is trusted. */
export function readClaims(token: string | null): Claims | null {
  try {
    const part = token?.split(".")[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    if (typeof json.sub !== "string" || typeof json.role !== "string") return null;
    const owes = json.second_factor;
    return { sub: json.sub, role: json.role, ...(owes === "enrol" || owes === "verify" ? { second_factor: owes } : {}) };
  } catch {
    return null;
  }
}

export type Account = "patient" | "staff";
export const accountOf = (role: string): Account => (role === "patient" ? "patient" : "staff");
/** The portal a role signs in to, and its home page. Only for links: each portal's RequireRole still checks the role. */
export const portalOf = (role: string) => (role === "clinical_reviewer" || role === "admin" ? "console" : role);
export const homeOf = (role: string) => `/${portalOf(role)}`;

// W2 owner decision (a), 2026-11-17, the same values as the server (identity/sessions.py): with no input for this long the
// screen signs out, so an unattended device stops showing the record. The server also ends the session on its own clock.
export const IDLE_MS: Record<Account, number> = { patient: 30 * 60_000, staff: 15 * 60_000 };
export const IDLE_WARNING_MS = 60_000; // the last part of IDLE_MS, with a warning on screen
const TELL_MS = 60_000; // input reaches the server's clock within this time

// Not secret (the refresh cookie is): the device id ties that cookie to this browser, so every tab shares it.
const DEVICE_KEY = "swasthyoid.device";
// Not secret either: whether this browser may hold a session of this kind ("1") or not ("0"), so a first visit asks the server for
// nothing. "0" from sign-out also keeps a reload from bringing back a session whose cookie the server could not clear.
const sessionKey = (account: Account) => `swasthyoid.session.${account}`;
const ACCOUNTS: Account[] = ["patient", "staff"];

// 6.1: whose record this tab has open, only the id, so that a reload stays there; every other tab starts with one's own.
const CARE_KEY = "swasthyoid.for";
function caredFor(): string | null {
  try {
    return sessionStorage.getItem(CARE_KEY);
  } catch {
    return null;
  }
}

/** Read a key, after setting it (a string) or removing it (null). Storage may be blocked: then nothing is kept. */
function store(key: string, value?: string | null): string | null {
  try {
    if (value === null) localStorage.removeItem(key);
    else if (value !== undefined) localStorage.setItem(key, value);
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Worth asking for? A browser from before sessionKey has a device id and no answer yet: asked once, then it is known. */
const maySignIn = (account: Account) => (store(sessionKey(account)) ?? (store(DEVICE_KEY) && store(`swasthyoid.signedOut.${account}`) !== "1" ? "1" : "0")) === "1";

/** This browser's id; a new one starts with no session of either kind. */
function openDevice(): string {
  const known = store(DEVICE_KEY);
  if (known) return known;
  ACCOUNTS.forEach((account) => store(sessionKey(account), "0"));
  return store(DEVICE_KEY, crypto.randomUUID()) ?? crypto.randomUUID();
}

interface Session {
  api: Client;
  claims: Claims | null;
  deviceId: string;
  signIn: (tokens: TokenPair) => void;
  /** Open the record of someone this patient looks after (their id), or one's own again (null). The caller then leaves the page. */
  careFor: (dependent: string | null) => void;
  signOut: () => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  expired: boolean; // the session ended (idle, signed out elsewhere, suspended) and could not be renewed
  /** After a reload: a new access token from the refresh cookie, tried once per kind of account. */
  restore: (account: Account) => void;
  restored: Record<Account, boolean>; // restore() for this account has finished, whatever the result
}

const SessionContext = createContext<Session | null>(null);

/** W2 (owner decision S8): the 15-minute access token lives in memory only; the refresh token is an HttpOnly cookie the page
 * cannot read. A refused request renews the access token once and is sent again; a reload renews it from the cookie. */
export function SessionProvider({ transport, initialToken = null, children }:
  { transport: Transport; initialToken?: string | null; children: ReactNode }) {
  const tokenRef = useRef<string | null>(initialToken);
  const [token, setToken] = useState<string | null>(initialToken);
  const careRef = useRef<string | null>(null); // read by every request, so it changes at once
  const [caring, setCaring] = useState<string | null>(() => (careRef.current = caredFor()));
  const careFor = useCallback((dependent: string | null) => {
    careRef.current = dependent;
    setCaring(dependent);
    try {
      if (dependent) sessionStorage.setItem(CARE_KEY, dependent);
      else sessionStorage.removeItem(CARE_KEY);
    } catch {
      // storage is blocked: a reload then shows one's own record
    }
  }, []);
  const [expired, setExpired] = useState(false);
  const [idle, setIdle] = useState(false); // the warning is open
  const [restored, setRestored] = useState<Record<Account, boolean>>({ patient: false, staff: false });
  const deviceId = useMemo(openDevice, []);
  const setAccess = useCallback((access: string | null) => {
    tokenRef.current = access;
    setToken(access);
  }, []);
  const settle = useCallback((account: Account) => setRestored((r) => (r[account] ? r : { ...r, [account]: true })), []);

  // One renewal at a time, in this tab (`pending`) and across tabs (navigator.locks): a refresh token works once, and two tabs
  // sending the same one would look like a stolen token and end the session.
  const pending = useRef<Partial<Record<Account, Promise<boolean>>>>({});
  const renew = useCallback((account: Account): Promise<boolean> => {
    // a browser that keeps nothing has no answer: it still renews while the page holds a token
    if (store(sessionKey(account)) === "0" || (!tokenRef.current && !maySignIn(account))) return Promise.resolve(false);
    const run = async () => {
      const response = await transport({ method: "POST", path: "/auth/refresh", body: { device_id: deviceId, account },
                                         headers: { Accept: "application/json", [CSRF_HEADER]: "1" } });
      const access = response.status === 200 ? (response.body as Partial<TokenPair> | null)?.access_token : undefined;
      const role = readClaims(access ?? null)?.role;
      if (response.status === 401) store(sessionKey(account), "0"); // only a clear no: a server that cannot be reached may say yes later
      if (!access || !role || accountOf(role) !== account) return false;
      store(sessionKey(account), "1");
      setAccess(access);
      return true;
    };
    pending.current[account] ??= (typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request(`swasthyoid-refresh-${account}`, run) : run())
      .catch(() => false)
      .finally(() => { delete pending.current[account]; });
    return pending.current[account];
  }, [transport, deviceId, setAccess]);

  const end = useCallback((account: Account | null) => {
    setAccess(null);
    setExpired(true);
    if (account) settle(account);
  }, [setAccess, settle]);

  // A sign-out this page did not see: in another tab it ends here too. And a page the browser kept whole in its memory comes back on
  // Back with the record still on it: it starts as after a reload, with the session the cookie has now, or none.
  useEffect(() => {
    const elsewhere = (e: StorageEvent) => {
      const role = readClaims(tokenRef.current)?.role;
      if (role && e.key === sessionKey(accountOf(role)) && e.newValue === "0") end(accountOf(role));
    };
    const shownAgain = (e: PageTransitionEvent) => {
      if (!e.persisted || !tokenRef.current) return;
      careFor(caredFor());
      setAccess(null);
      setRestored({ patient: false, staff: false });
    };
    window.addEventListener("storage", elsewhere);
    window.addEventListener("pageshow", shownAgain);
    return () => {
      window.removeEventListener("storage", elsewhere);
      window.removeEventListener("pageshow", shownAgain);
    };
  }, [end, careFor, setAccess]);

  // a 401 on a signed-in request: renew once and send it again; if that fails the session is over, and RequireRole sends the
  // user to sign in again with a note saying why. The same when the second step is asked for and this token does not say so
  // (it is from before the step was switched on): the new one does, and RequireRole then asks for the code
  const api = useMemo(() => createClient(async (request) => {
    const response = await transport(request);
    const { role, second_factor } = readClaims(tokenRef.current) ?? {};
    const unsaid = response.status === 403 && !second_factor && (response.body as { code?: string } | null)?.code === "second_factor_required";
    if ((response.status !== 401 && !unsaid) || !request.headers.Authorization) return response;
    if (role && await renew(accountOf(role)) && tokenRef.current) {
      return transport({ ...request, headers: { ...request.headers, Authorization: `Bearer ${tokenRef.current}` } });
    }
    end(role ? accountOf(role) : null);
    return response;
  }, () => tokenRef.current, () => (readClaims(tokenRef.current)?.role === "patient" ? careRef.current : null)), [transport, renew, end]);

  const restore = useCallback((account: Account) => {
    if (restored[account] || readClaims(tokenRef.current)) return; // a token that cannot be read counts as none
    renew(account).finally(() => settle(account));
  }, [restored, renew, settle]);

  const signIn = useCallback((tokens: TokenPair) => {
    const role = readClaims(tokens.access_token)?.role;
    if (role) store(sessionKey(accountOf(role)), "1");
    careFor(null); // it may be somebody else who signs in
    setAccess(tokens.access_token);
    setExpired(false);
  }, [setAccess, careFor]);

  // The server counts only requests as activity, so reading or typing without one must be reported, or it would end the
  // session before the warning. Any light request does; a refusal ends the session here too.
  const tell = useCallback(() => { api.request("GET", "/auth/sessions").catch(() => {}); }, [api]);

  // the idle timeout on screen: no pointer, key, touch or scroll input for IDLE_MS. While the warning is open only its
  // buttons count.
  const role = readClaims(token)?.role;
  useEffect(() => {
    if (!role) {
      setIdle(false);
      return;
    }
    if (idle) {
      const last = window.setTimeout(() => end(accountOf(role)), IDLE_WARNING_MS);
      return () => window.clearTimeout(last);
    }
    let timer = 0, telling = 0;
    const restart = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), IDLE_MS[accountOf(role)] - IDLE_WARNING_MS);
    };
    const reset = () => {
      restart();
      telling ||= window.setTimeout(() => { telling = 0; tell(); }, TELL_MS);
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true, capture: true }));
    restart();
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(telling);
      events.forEach((e) => window.removeEventListener(e, reset, { capture: true }));
    };
  }, [role, end, idle, tell]);
  const stay = useCallback(() => {
    setIdle(false);
    tell();
  }, [tell]);

  // W2: the server ends the session first (a token that was copied stops working at once) and clears the refresh cookie; the
  // token is dropped here even if that call fails, so signing out never leaves the user signed in on this screen
  const leave = useCallback(async (path: "/auth/logout" | "/auth/logout-all") => {
    const role = readClaims(tokenRef.current)?.role;
    if (role) {
      store(sessionKey(accountOf(role)), "0");
      settle(accountOf(role));
      // the offline copy and the reminders on this phone go with a sign-out by hand, not with the idle one
      if (role === "patient") { dropPush(); forget(); }
    }
    try {
      if (tokenRef.current) await api.request("POST", path);
    } catch {
      // offline or already ended: the token still goes, and it runs out within 15 minutes
    }
    careFor(null);
    setAccess(null);
  }, [api, setAccess, settle, careFor]);
  const signOut = useCallback(() => leave("/auth/logout"), [leave]);
  const signOutEverywhere = useCallback(() => leave("/auth/logout-all"), [leave]);
  const claims = useMemo(() => {
    const own = readClaims(token);
    return own?.role === "patient" && caring ? { ...own, sub: caring, guardian: own.sub } : own;
  }, [token, caring]);
  const value = useMemo(() => ({ api, claims, deviceId, signIn, careFor, signOut, signOutEverywhere, expired, restore,
                                 restored }),
    [api, claims, deviceId, signIn, careFor, signOut, signOutEverywhere, expired, restore, restored]);
  const { t } = useI18n();
  return (
    <SessionContext.Provider value={value}>
      {children}
      <ConfirmDialog open={idle && role !== undefined} title={t("idle.title")} cancelLabel={t("idle.stay")}
                     confirmLabel={t("common.signOut")} onCancel={stay} onConfirm={signOut}>
        <p>{t("idle.body")}</p>
      </ConfirmDialog>
    </SessionContext.Provider>
  );
}

export function useSession(): Session {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession needs a SessionProvider");
  return value;
}

/** Child routes only for a signed-in user of this role (or one of these roles); everyone else goes to `login`, which returns to
 * the page asked for (a QR link opened before signing in). After a reload it first tries the refresh cookie. */
export function RequireRole({ role, login }: { role: string | string[]; login: string }) {
  const { claims, restore, restored } = useSession();
  const { pathname, search } = useLocation();
  const roles = [role].flat();
  const account = accountOf(roles[0]);
  useEffect(() => {
    if (!claims) restore(account);
  }, [claims, account, restore]);
  if (claims && roles.includes(claims.role)) return claims.second_factor ? <SecondFactor key={claims.second_factor} step={claims.second_factor} /> : <Outlet />;
  if (!claims && !restored[account]) return <Loading />;
  return <Navigate to={login} replace state={{ from: pathname + search }} />;
}

/** The signed-in user's home page; null when signed out; undefined while a reload still looks for a session in the cookie,
 * the patient's first, then the staff's (a renewal at a time). No new state: the token and `restored` say it all. */
export function useHome(): string | null | undefined {
  const { claims, restore, restored } = useSession();
  const looking = claims ? null : !restored.patient ? "patient" : !restored.staff ? "staff" : null;
  useEffect(() => {
    if (looking) restore(looking);
  }, [looking, restore]);
  return claims ? homeOf(claims.role) : looking ? undefined : null;
}

/** Load data on mount and when `deps` change. `reload()` runs the load again. */
export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean }>({ loading: true });
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    setState((s) => ({ ...s, loading: true }));
    load().then((data) => live && setState({ data, loading: false }), (error) => live && setState({ error, loading: false }));
    return () => {
      live = false;
    };
  }, [...deps, round]); // `load` is a new closure every render; `deps` says when it really changed
  return { ...state, reload: () => setRound((n) => n + 1) };
}
