/**
 * Browser-only client for the private `orca-hr-docs` service. Every request goes straight from the
 * employee's browser to the service's own origin (hr-pilot.orca.internal over the VPN) with the
 * service's session cookie. Nothing passes through the portal's server, Vercel, or the ORCA Backend
 * API, and the portal never sees the document bytes or the service's session.
 */
import { signInEntryUrl } from "./handoff";
import { connectionFromProbe, errorMessage, parseDocuments, type Connection, type HrDocument } from "./model";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

const PROBE_TIMEOUT_MS = 5000;

export class HrDocsError extends Error {
  constructor(
    message: string,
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
  let csrfToken: string | null = null;

  async function call(path: string, init: RequestInit = {}): Promise<unknown> {
    let res: Response;
    try {
      res = await fetchImpl(`${baseUrl}${path}`, { ...init, credentials: "include", cache: "no-store", mode: "cors" });
    } catch {
      throw new HrDocsError("Can't reach the HR documents service. Check that the ORCA VPN is on.", null);
    }
    const body = await readJson(res);
    if (!res.ok) throw new HrDocsError(errorMessage(res.status, body), res.status);
    return body;
  }

  function postHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return { ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}), ...extra };
  }

  return {
    baseUrl,

    /**
     * Is the service reachable (VPN on, certificate trusted), and is this browser signed in to it?
     * A network failure or timeout means unreachable; we can't tell "VPN off" from "certificate not
     * trusted" from inside the page, so the UI names both.
     */
    async probe(): Promise<Connection> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
      const get = (path: string) =>
        fetchImpl(`${baseUrl}${path}`, { credentials: "include", cache: "no-store", mode: "cors", signal: controller.signal });
      try {
        try {
          await get("/v1/health");
        } catch {
          csrfToken = null;
          return connectionFromProbe(null, null);
        }
        try {
          const res = await get("/v1/me");
          const connection = connectionFromProbe(res.status, await readJson(res));
          csrfToken = connection.kind === "ready" ? connection.csrfToken : null;
          return connection;
        } catch {
          // The service answered /v1/health but refused /v1/me at the browser level: almost
          // always CORS (this page's origin isn't on the service's allow-list).
          csrfToken = null;
          return { kind: "refused" };
        }
      } finally {
        clearTimeout(timer);
      }
    },

    async listDocuments(): Promise<HrDocument[]> {
      return parseDocuments(await call("/v1/documents"));
    },

    async upload(file: File, label?: string): Promise<void> {
      const form = new FormData();
      form.append("file", file, file.name);
      if (label) form.append("label", label);
      await call("/v1/documents", { method: "POST", body: form, headers: postHeaders() });
    },

    /** Files an access request. Re-sending the same key returns the same request, never a second one. */
    async requestAccess(documentId: string, idempotencyKey: string): Promise<void> {
      await call(`/v1/documents/${encodeURIComponent(documentId)}/requests`, {
        method: "POST",
        headers: postHeaders({ "Idempotency-Key": idempotencyKey }),
      });
    },

    signInUrl(returnTo: string): string {
      return signInEntryUrl(baseUrl, returnTo, "portal");
    },
  };
}

export type HrDocsClient = ReturnType<typeof createHrDocsClient>;
