import type { ApiErrorBody } from "./types";

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiRequest {
  method: Method;
  path: string; // under /api/v1, e.g. "/auth/refresh"
  headers: Record<string, string>;
  body?: unknown; // JSON-serialisable, or FormData for uploads
  binary?: boolean; // the caller wants the body as a Blob (images)
  waitMs?: number; // longer than WAIT_MS, for an answer that takes its time
}

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** How a request reaches a server: fetch for the real API, or the in-memory mock (api/mock.ts). */
export type Transport = (request: ApiRequest) => Promise<ApiResponse>;

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
  }
}

function asError(status: number, body: unknown): ApiError {
  const b = body as Partial<ApiErrorBody> | null;
  if (b && typeof b.code === "string" && typeof b.message === "string") {
    return new ApiError(status, b.code, b.message, b.details ?? {});
  }
  // FastAPI answers a route it does not have with a bare 404/405: say the screen is not on the server yet (docs/ROUTES.md)
  if (status === 404 || status === 405) return new ApiError(status, "not_built", `HTTP ${status}`);
  // a proxy in front of a stopped or unreachable API answers 502/503/504 with no API body: the server can't be reached
  if (status === 502 || status === 503 || status === 504) return new ApiError(status, "network_unavailable", `HTTP ${status}`);
  return new ApiError(status, "unexpected_response", `HTTP ${status}`); // never echo an unknown body
}

/** How long to wait for a whole answer. Photos on a slow phone connection need longer than the rest. */
const WAIT_MS = 30_000;
const FILE_WAIT_MS = 5 * 60_000;

export function fetchTransport(base = "/api/v1"): Transport {
  return async ({ method, path, headers, body, binary, waitMs }) => {
    const form = body instanceof FormData; // the browser sets the multipart boundary itself
    let response: Response, text: string;
    try {
      response = await fetch(base + path, {
        method,
        headers: body === undefined || form ? headers : { "Content-Type": "application/json", ...headers },
        body: body === undefined ? undefined : form ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(form || binary ? FILE_WAIT_MS : waitMs ?? WAIT_MS),
      });
      if (binary && response.ok) return { status: response.status, body: await response.blob() };
      text = await response.text();
    } catch (e) {
      if ((e as Error | null)?.name === "TimeoutError") {
        return { status: 0, body: { code: "timeout", message: "The server did not answer in time.", details: {} } };
      }
      return { status: 0, body: { code: "network_unavailable", message: "The server could not be reached.", details: {} } };
    }
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    return { status: response.status, body: parsed };
  };
}

export interface RequestOptions {
  body?: unknown;
  idempotencyKey?: string;
  binary?: boolean;
  waitMs?: number;
}

/** Sent on every request: the server gives the web its refresh token only as a cookie, and renews from that cookie only when
 * this header is present (a cross-site form cannot send it). */
export const CSRF_HEADER = "X-SwasthyoID-CSRF";

/** Whose record a guardian's request is about (server: api/deps.py DEPENDENT_HEADER). Never on what belongs to the person signed in. */
export const DEPENDENT_HEADER = "X-SwasthyoID-For";
const OWN_ONLY = /^\/(auth|dependents)(\/|$)/;

/** A typed client. Writes always carry an Idempotency-Key (FRD section 7); the token stays in memory, never in storage. */
export function createClient(transport: Transport, getToken: () => string | null = () => null, getDependent: () => string | null = () => null) {
  async function request<T>(method: Method, path: string, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json", [CSRF_HEADER]: "1" };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const dependent = getDependent();
    if (dependent && !OWN_ONLY.test(path)) headers[DEPENDENT_HEADER] = dependent;
    if (method !== "GET") headers["Idempotency-Key"] = options.idempotencyKey ?? crypto.randomUUID();
    const response = await transport({ method, path, headers, body: options.body, binary: options.binary, waitMs: options.waitMs });
    if (response.status >= 200 && response.status < 300) return response.body as T;
    throw asError(response.status, response.body);
  }
  return { request };
}

export type Client = ReturnType<typeof createClient>;
