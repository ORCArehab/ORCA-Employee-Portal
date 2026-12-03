/**
 * HR documents pilot: the shapes the private `orca-hr-docs` service returns, and the pure logic the
 * "HR documents" page uses to decide what to show. No fetching here (see client.ts), so it's testable.
 *
 * The service lives on the office server, reachable only over the ORCA WireGuard VPN. The browser talks
 * to it directly; nothing here goes through the portal's server, Vercel, or the ORCA Backend API.
 */

/** Default base URL of the private service. Override with NEXT_PUBLIC_HR_DOCS_URL. */
export const DEFAULT_HR_DOCS_URL = "https://hr-pilot.orca.internal:8443";

/** Biggest upload the page will try to send. The service enforces its own cap too. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MiB, the service's HRDOCS_MAX_UPLOAD_BYTES default

export type RequestStatus = "pending" | "approved" | "denied" | "expired";

export interface LatestRequest {
  requestId: string;
  status: RequestStatus;
  expiresAt: string | null;
  grantId: string | null;
}

export interface HrDocument {
  documentId: string;
  filename: string;
  sizeBytes: number | null;
  uploadedAt: string | null;
  latestRequest: LatestRequest | null;
}

/** Normalizes a configured base URL: trims and drops trailing slashes. Only https is accepted. */
export function resolveBaseUrl(configured: string | undefined | null): string {
  const value = (configured ?? "").trim().replace(/\/+$/, "");
  if (!value) return DEFAULT_HR_DOCS_URL;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return DEFAULT_HR_DOCS_URL;
    return url.origin + url.pathname.replace(/\/+$/, "");
  } catch {
    return DEFAULT_HR_DOCS_URL;
  }
}

const STATUSES: readonly RequestStatus[] = ["pending", "approved", "denied", "expired"];

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : typeof value === "number" ? String(value) : null;
}

export function parseStatus(value: unknown): RequestStatus | null {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value) ? (value as RequestStatus) : null;
}

export function parseLatestRequest(raw: unknown): LatestRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const requestId = str(r.request_id ?? r.id);
  const status = parseStatus(r.status);
  if (!requestId || !status) return null;
  return { requestId, status, expiresAt: str(r.expires_at), grantId: str(r.grant_id) };
}

/** Accepts `{documents:[...]}` or a bare array; drops entries without an id. */
export function parseDocuments(raw: unknown): HrDocument[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? (raw as { documents?: unknown }).documents : null;
  if (!Array.isArray(list)) return [];
  const docs: HrDocument[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const d = item as Record<string, unknown>;
    const documentId = str(d.document_id ?? d.id);
    if (!documentId) continue;
    docs.push({
      documentId,
      filename: str(d.label ?? d.filename) ?? "Document",
      sizeBytes: typeof d.size_bytes === "number" ? d.size_bytes : null,
      uploadedAt: str(d.uploaded_at ?? d.created_at),
      latestRequest: parseLatestRequest(d.latest_request ?? d.request),
    });
  }
  return docs;
}

/** What the page shows for one document. */
export type DocumentState =
  | { kind: "none" }
  | { kind: "pending"; requestId: string }
  | { kind: "approved"; requestId: string; grantId: string; expiresAt: string; secondsLeft: number }
  | { kind: "expired"; requestId: string }
  | { kind: "denied"; requestId: string };

/**
 * Decides a document's state from its latest request and the current time. An approved request whose
 * expiry has passed is shown as expired (the service refuses the view then anyway). An approved request
 * without a grant id or expiry can't be opened, so it is treated as still waiting.
 */
export function documentState(req: LatestRequest | null, nowMs: number): DocumentState {
  if (!req) return { kind: "none" };
  switch (req.status) {
    case "pending":
      return { kind: "pending", requestId: req.requestId };
    case "denied":
      return { kind: "denied", requestId: req.requestId };
    case "expired":
      return { kind: "expired", requestId: req.requestId };
    case "approved": {
      const expiresMs = req.expiresAt ? Date.parse(req.expiresAt) : NaN;
      if (!req.grantId || Number.isNaN(expiresMs)) return { kind: "pending", requestId: req.requestId };
      const secondsLeft = Math.floor((expiresMs - nowMs) / 1000);
      if (secondsLeft <= 0) return { kind: "expired", requestId: req.requestId };
      return { kind: "approved", requestId: req.requestId, grantId: req.grantId, expiresAt: req.expiresAt!, secondsLeft };
    }
  }
}

/** "4:05" for 245 seconds. */
export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** The direct view URL on the private service. Opened as a top-level tab, never proxied. */
export function viewUrl(baseUrl: string, grantId: string): string {
  return `${baseUrl}/v1/grants/${encodeURIComponent(grantId)}/view`;
}

/** Client-side checks before an upload. The service checks the PDF magic bytes and size again. */
export function checkUpload(file: { name: string; type: string; size: number }): string | null {
  const looksPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  if (!looksPdf) return "Only PDF files can be uploaded.";
  if (file.size === 0) return "That file is empty.";
  if (file.size > MAX_UPLOAD_BYTES) return `That file is larger than ${Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB.`;
  return null;
}

/** The connection to the private service, as the page sees it. */
export type Connection =
  | { kind: "checking" }
  | { kind: "unreachable" }
  | { kind: "refused" }
  | { kind: "signed-out" }
  | { kind: "deactivated" }
  | { kind: "ready"; displayName: string | null; csrfToken: string | null };

/** Maps an error response from the service to a sentence for the employee. */
export function errorMessage(status: number, body: unknown): string {
  const code = body && typeof body === "object" ? (body as { error?: unknown }).error : null;
  if (status === 413 || code === "too_large") return "That file is over the 10 MB limit.";
  if (status === 415 || code === "not_pdf") return "That file isn't a PDF. Only PDF files can be uploaded.";
  if (status === 401 || code === "not_signed_in") return "Your HR documents sign-in has ended. Sign in again.";
  if (status === 403) return "You aren't allowed to do that.";
  if (status === 404) return "That item wasn't found.";
  return "Something went wrong on the HR documents service. Please try again.";
}

/** Maps the /v1/me probe result to a connection state. `null` status means the request never got an answer. */
export function connectionFromProbe(status: number | null, body: unknown): Connection {
  if (status === null) return { kind: "unreachable" };
  if (status === 401) return { kind: "signed-out" };
  if (status === 403) return { kind: "deactivated" };
  if (status >= 200 && status < 300) {
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
    if (b.active === false) return { kind: "deactivated" };
    return { kind: "ready", displayName: str(b.display_name) ?? str(b.email), csrfToken: str(b.csrf_token) };
  }
  return { kind: "unreachable" };
}
