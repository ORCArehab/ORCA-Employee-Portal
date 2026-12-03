import { describe, expect, it } from "vitest";
import { createHrDocsClient } from "./client";
import { handoffCallbackUrl, isValidHandoffState, signInEntryUrl } from "./handoff";
import {
  DEFAULT_HR_DOCS_URL,
  checkUpload,
  connectionFromProbe,
  documentState,
  formatCountdown,
  parseDocuments,
  resolveBaseUrl,
  viewUrl,
} from "./model";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const STATE = "A".repeat(43);

describe("HR documents: service address", () => {
  it("defaults to the private service and refuses anything that isn't https", () => {
    expect(resolveBaseUrl(undefined)).toBe(DEFAULT_HR_DOCS_URL);
    expect(resolveBaseUrl("https://hr-pilot.orca.internal:8443/")).toBe("https://hr-pilot.orca.internal:8443");
    expect(resolveBaseUrl("http://hr-pilot.orca.internal:8443")).toBe(DEFAULT_HR_DOCS_URL);
    expect(resolveBaseUrl("not a url")).toBe(DEFAULT_HR_DOCS_URL);
  });

  it("builds the view URL on the service's own origin", () => {
    expect(viewUrl(DEFAULT_HR_DOCS_URL, "g-1")).toBe("https://hr-pilot.orca.internal:8443/v1/grants/g-1/view");
  });
});

describe("HR documents: document state", () => {
  const approved = (expiresAt: string | null, grantId: string | null = "g1") => ({ requestId: "r1", status: "approved" as const, expiresAt, grantId });

  it("covers no request, pending, denied and expired", () => {
    expect(documentState(null, NOW).kind).toBe("none");
    expect(documentState({ requestId: "r1", status: "pending", expiresAt: null, grantId: null }, NOW).kind).toBe("pending");
    expect(documentState({ requestId: "r1", status: "denied", expiresAt: null, grantId: null }, NOW).kind).toBe("denied");
    expect(documentState({ requestId: "r1", status: "expired", expiresAt: null, grantId: "g1" }, NOW).kind).toBe("expired");
  });

  it("counts down an approved grant and shows it expired once the time has passed", () => {
    const open = documentState(approved("2026-12-02T12:04:05Z"), NOW);
    expect(open).toMatchObject({ kind: "approved", grantId: "g1", secondsLeft: 245 });
    expect(documentState(approved("2026-12-02T12:00:00Z"), NOW).kind).toBe("expired");
    expect(documentState(approved("2026-12-02T11:59:00Z"), NOW).kind).toBe("expired");
  });

  it("doesn't offer a view for an approval without a grant or expiry", () => {
    expect(documentState(approved(null), NOW).kind).toBe("pending");
    expect(documentState(approved("2026-12-02T12:04:05Z", null), NOW).kind).toBe("pending");
  });

  it("formats the countdown", () => {
    expect(formatCountdown(245)).toBe("4:05");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-3)).toBe("0:00");
  });
});

describe("HR documents: parsing", () => {
  it("reads the service's documents list and skips entries without an id", () => {
    const docs = parseDocuments({
      documents: [
        { document_id: "d1", label: "State license", filename: "x.pdf", size_bytes: 2048, uploaded_at: "2026-12-02T10:00:00Z", latest_request: { request_id: "r1", status: "approved", expires_at: "2026-12-02T12:05:00Z", grant_id: "g1" } },
        { document_id: "d2", filename: "y.pdf", latest_request: null },
        { label: "no id" },
      ],
    });
    expect(docs).toHaveLength(2);
    expect(docs[0]).toEqual({ documentId: "d1", filename: "State license", sizeBytes: 2048, uploadedAt: "2026-12-02T10:00:00Z", latestRequest: { requestId: "r1", status: "approved", expiresAt: "2026-12-02T12:05:00Z", grantId: "g1" } });
    expect(docs[1].filename).toBe("y.pdf");
    expect(docs[1].latestRequest).toBeNull();
    expect(parseDocuments(null)).toEqual([]);
  });

  it("ignores an unknown request status rather than guessing", () => {
    const [doc] = parseDocuments({ documents: [{ document_id: "d1", latest_request: { request_id: "r1", status: "weird" } }] });
    expect(doc.latestRequest).toBeNull();
  });
});

describe("HR documents: connection", () => {
  it("maps the /v1/me probe to the states the page shows", () => {
    expect(connectionFromProbe(null, null).kind).toBe("unreachable");
    expect(connectionFromProbe(401, { error: "not_signed_in" }).kind).toBe("signed-out");
    expect(connectionFromProbe(403, null).kind).toBe("deactivated");
    expect(connectionFromProbe(200, { display_name: "Test Person", active: false }).kind).toBe("deactivated");
    expect(connectionFromProbe(200, { display_name: "Test Person", csrf_token: "c" })).toEqual({ kind: "ready", displayName: "Test Person", csrfToken: "c" });
    expect(connectionFromProbe(502, null).kind).toBe("unreachable");
  });
});

describe("HR documents: upload checks", () => {
  it("accepts PDFs up to 10 MiB only", () => {
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 1000 })).toBeNull();
    expect(checkUpload({ name: "a.png", type: "image/png", size: 1000 })).toMatch(/PDF/);
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 0 })).toMatch(/empty/);
    expect(checkUpload({ name: "a.pdf", type: "application/pdf", size: 10 * 1024 * 1024 + 1 })).toMatch(/10 MB/);
  });
});

describe("HR documents: sign-in handoff", () => {
  it("accepts only the service's 43-character base64url state", () => {
    expect(isValidHandoffState(STATE)).toBe(true);
    expect(isValidHandoffState("A".repeat(42))).toBe(false);
    expect(isValidHandoffState(`${"A".repeat(42)}/`)).toBe(false);
    expect(isValidHandoffState(null)).toBe(false);
  });

  it("sends the browser only to the configured service's callback", () => {
    expect(handoffCallbackUrl(DEFAULT_HR_DOCS_URL, "C".repeat(43), STATE)).toBe(
      `https://hr-pilot.orca.internal:8443/v1/auth/callback?code=${"C".repeat(43)}&state=${STATE}`,
    );
    expect(signInEntryUrl(DEFAULT_HR_DOCS_URL, "http://localhost:3000/hr-documents")).toBe(
      "https://hr-pilot.orca.internal:8443/v1/auth/sign-in?return_to=http%3A%2F%2Flocalhost%3A3000%2Fhr-documents&via=portal",
    );
  });
});

describe("HR documents: every browser request goes to the private service", () => {
  function recorder(responses: Record<string, { status: number; body: unknown }>) {
    const calls: { host: string; path: string; method: string; credentials?: RequestCredentials; headers: string[] }[] = [];
    const fetchImpl = async (input: string, init?: RequestInit) => {
      const url = new URL(input);
      calls.push({
        host: url.host,
        path: url.pathname,
        method: init?.method ?? "GET",
        credentials: init?.credentials,
        headers: Object.keys((init?.headers as Record<string, string>) ?? {}),
      });
      const r = responses[`${init?.method ?? "GET"} ${url.pathname}`] ?? { status: 404, body: { error: "not_found" } };
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    };
    return { calls, fetchImpl };
  }

  it("probes, lists, uploads and requests against hr-pilot.orca.internal with the cookie and CSRF token", async () => {
    const { calls, fetchImpl } = recorder({
      "GET /v1/health": { status: 200, body: { ok: true } },
      "GET /v1/me": { status: 200, body: { display_name: "Test", csrf_token: "csrf" } },
      "GET /v1/documents": { status: 200, body: { documents: [] } },
      "POST /v1/documents": { status: 201, body: { document_id: "d1" } },
      "POST /v1/documents/d1/requests": { status: 201, body: { request_id: "r1", status: "pending" } },
    });
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl);
    expect((await client.probe()).kind).toBe("ready");
    await client.listDocuments();
    await client.upload(new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], "synthetic.pdf", { type: "application/pdf" }));
    await client.requestAccess("d1", "key-12345678");

    expect(new Set(calls.map((c) => c.host))).toEqual(new Set(["hr-pilot.orca.internal:8443"]));
    expect(calls.every((c) => c.credentials === "include")).toBe(true);
    const posts = calls.filter((c) => c.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts.every((c) => c.headers.includes("X-CSRF-Token"))).toBe(true);
    expect(posts[1].headers).toContain("Idempotency-Key");
  });

  it("reports unreachable when the service can't be reached (VPN off)", async () => {
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, async () => {
      throw new TypeError("Failed to fetch");
    });
    expect((await client.probe()).kind).toBe("unreachable");
  });

  it("reports refused when health answers but /v1/me is blocked (origin not allowed)", async () => {
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, async (input) => {
      if (input.endsWith("/v1/health")) return new Response("{}", { status: 200 });
      throw new TypeError("CORS");
    });
    expect((await client.probe()).kind).toBe("refused");
  });

  it("explains the service's upload refusals", async () => {
    const { fetchImpl } = recorder({ "POST /v1/documents": { status: 413, body: { error: "too_large" } } });
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl);
    await expect(client.upload(new File(["x"], "a.pdf"))).rejects.toThrow(/10 MB/);
  });
});
