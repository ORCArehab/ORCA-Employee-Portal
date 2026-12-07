/**
 * Browser-only client for the private `orca-hr-docs` service. Every request goes straight from the
 * employee's browser to the service's own origin (NEXT_PUBLIC_HR_DOCS_URL, over the VPN) with the
 * service's session cookie. Nothing passes through the portal's server, Vercel, or the ORCA Backend
 * API, and the portal never sees the document bytes or the service's session.
 */
import { signInEntryUrl } from "./handoff";
import { connectionFromProbe, errorMessage, parseDocuments, serviceUrl, type Connection, type HrDocument } from "./model";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Each probe request gets its own budget, so a slow /v1/health can't eat /v1/me's. */
export const PROBE_TIMEOUT_MS = 5000;
const ACTION_TIMEOUT_MS = 60_000;

export const SIGN_IN_AGAIN = "Your HR documents sign-in has ended. Sign in again.";

export class HrDocsError extends Error {
  constructor(
    message: string,
    /** HTTP status; null when the service never answered. 401 means "signed out": the page shows sign-in. */
    readonly status: number | null,
  ) {
    super(message);
  }
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function createHrDocsClient(baseUrl: string, fetchImpl: FetchLike = (i, init) => fetch(i, init)) {
  /**
   * The CSRF token from the last successful /v1/me. Only a definitive answer changes it: a new token,
   * or "signed out / deactivated" clears it. A probe that merely failed (network, timeout, 5xx) never
   * clears it, so a background refresh can't pull it out from under an action in progress.
   */
  let csrfToken: string | null = null;

  async function timedFetch(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(serviceUrl(baseUrl, path), { ...init, credentials: "include", cache: "no-store", mode: "cors", signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await timedFetch(path, init, ACTION_TIMEOUT_MS);
    } catch {
      throw new HrDocsError("Can't reach the HR documents service. Check that the ORCA VPN is on.", null);
    }
    const body = await readJson(res);
    if (res.status === 401) csrfToken = null;
    if (!res.ok) throw new HrDocsError(errorMessage(res.status, body), res.status);
    return body;
  }

  async function probe(): Promise<Connection> {
    try {
      const health = await timedFetch("/v1/health", {}, PROBE_TIMEOUT_MS);
      if (!health.ok) return { kind: "unreachable" };
    } catch {
      // Network failure, DNS, untrusted certificate or timeout: indistinguishable from inside the page.
      return { kind: "unreachable" };
    }
    let res: Response;
    try {
      res = await timedFetch("/v1/me", {}, PROBE_TIMEOUT_MS);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { kind: "unreachable" };
      // /v1/health answered but /v1/me was blocked at the browser level: almost always CORS.
      return { kind: "refused" };
    }
    const connection = connectionFromProbe(res.status, await readJson(res));
    if (connection.kind === "ready") csrfToken = connection.csrfToken;
    else if (connection.kind === "signed-out" || connection.kind === "deactivated") csrfToken = null;
    return connection;
  }

  /** POST headers with the CSRF token. Never sends a POST without one: re-probes once, else "sign in again". */
  async function postHeaders(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    if (!csrfToken) await probe();
    if (!csrfToken) throw new HrDocsError(SIGN_IN_AGAIN, 401);
    return { "X-CSRF-Token": csrfToken, ...extra };
  }

  return {
    baseUrl,

    /**
     * Is the service reachable (VPN on, certificate trusted), and is this browser signed in to it?
     * unreachable = no answer or /v1/health not ok; refused = CORS; service-error = /v1/me 5xx.
     */
    probe,

    async listDocuments(): Promise<HrDocument[]> {
      return parseDocuments(await call("/v1/documents"));
    },

    async upload(file: File, label?: string): Promise<void> {
      const form = new FormData();
      form.append("file", file, file.name);
      if (label) form.append("label", label);
      await call("/v1/documents", { method: "POST", body: form, headers: await postHeaders() });
    },

    /** Files an access request. Re-sending the same key returns the same request, never a second one. */
    async requestAccess(documentId: string, idempotencyKey: string): Promise<void> {
      await call(`/v1/documents/${encodeURIComponent(documentId)}/requests`, {
        method: "POST",
        headers: await postHeaders({ "Idempotency-Key": idempotencyKey }),
      });
    },

    signInUrl(returnTo: string): string {
      return signInEntryUrl(baseUrl, returnTo, "portal");
    },
  };
}

export type HrDocsClient = ReturnType<typeof createHrDocsClient>;
