import { describe, expect, it, vi } from "vitest";
import { createHrDocsClient } from "./client";
import { handoffCallbackUrl, isValidHandoffState, signInEntryUrl } from "./handoff";
import {
  DEFAULT_HR_DOCS_URL,
  checkUpload,
  connectionFromProbe,
  documentState,
  formatCountdown,
  formatDateTime,
  parseDocuments,
  parseServiceBase,
  serviceUrl,
  viewUrl,
} from "./model";

const NOW = Date.parse("2026-12-02T12:00:00Z");
const STATE = "A".repeat(43);

describe("HR documents: service address", () => {
  it("defaults to the private service only when unset", () => {
    expect(parseServiceBase(undefined)).toEqual({ ok: true, baseUrl: DEFAULT_HR_DOCS_URL });
    expect(parseServiceBase("  ")).toEqual({ ok: true, baseUrl: DEFAULT_HR_DOCS_URL });
    expect(parseServiceBase("https://hr-pilot.orca.internal:8443/")).toEqual({ ok: true, baseUrl: "https://hr-pilot.orca.internal:8443" });
    expect(parseServiceBase("https://other.example.test")).toEqual({ ok: true, baseUrl: "https://other.example.test" });
  });

  it("never falls back to the pilot host in production", () => {
    expect(parseServiceBase(undefined, { production: true })).toEqual({ ok: false, error: "NEXT_PUBLIC_HR_DOCS_URL must be set in production." });
    expect(parseServiceBase("  ", { production: true }).ok).toBe(false);
    expect(parseServiceBase("https://hrdocs.orcarehab.com:8443", { production: true })).toEqual({ ok: true, baseUrl: "https://hrdocs.orcarehab.com:8443" });
    expect(parseServiceBase("http://hrdocs.orcarehab.com:8443", { production: true }).ok).toBe(false);
    expect(parseServiceBase(undefined, { production: false })).toEqual({ ok: true, baseUrl: DEFAULT_HR_DOCS_URL });
  });

  it("reads NODE_ENV for the production rule (config error on the page and in the handoff route)", async () => {
    const { hrDocsServiceBase } = await import("./config");
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_URL", "");
    expect(hrDocsServiceBase().ok).toBe(false);
    expect(quiet).toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_URL", "https://hrdocs.orcarehab.com:8443");
    expect(hrDocsServiceBase()).toEqual({ ok: true, baseUrl: "https://hrdocs.orcarehab.com:8443" });
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_URL", "");
    expect(hrDocsServiceBase()).toEqual({ ok: true, baseUrl: DEFAULT_HR_DOCS_URL });
    vi.unstubAllEnvs();
    quiet.mockRestore();
  });

  it("treats a set-but-invalid address as a configuration error, never a fallback", () => {
    for (const value of ["http://hr-pilot.orca.internal:8443", "not a url", "https://hr-pilot.orca.internal:8443/api", "https://h.test/?x=1", "https://h.test/#f", "https://u:p@h.test"]) {
      const base = parseServiceBase(value);
      expect(base.ok).toBe(false);
    }
  });

  it("builds every service URL the same way", () => {
    expect(serviceUrl(DEFAULT_HR_DOCS_URL, "/v1/me")).toBe("https://hr-pilot.orca.internal:8443/v1/me");
    expect(serviceUrl(DEFAULT_HR_DOCS_URL, "/v1/auth/sign-in", { via: "portal" })).toBe("https://hr-pilot.orca.internal:8443/v1/auth/sign-in?via=portal");
    expect(() => serviceUrl(DEFAULT_HR_DOCS_URL, "v1/me")).toThrow();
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

  it("shows a dash for missing or invalid dates", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("not a date")).toBe("—");
    expect(formatDateTime("2026-12-02T20:00:00Z")).toMatch(/Dec 2, 2026/);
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
    expect(connectionFromProbe(502, null)).toEqual({ kind: "service-error", status: 502 });
    expect(connectionFromProbe(500, null).kind).toBe("service-error");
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

  const READY = {
    "GET /v1/health": { status: 200, body: { ok: true } },
    "GET /v1/me": { status: 200, body: { display_name: "Test", csrf_token: "csrf" } },
  };

  it("explains the service's upload refusals", async () => {
    const { fetchImpl } = recorder({ ...READY, "POST /v1/documents": { status: 413, body: { error: "too_large" } } });
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl);
    await client.probe();
    await expect(client.upload(new File(["x"], "a.pdf"))).rejects.toThrow(/10 MB/);
  });

  it("counts a non-ok /v1/health or a timeout as unreachable, and a /v1/me 5xx as a service error", async () => {
    expect((await createHrDocsClient(DEFAULT_HR_DOCS_URL, recorder({ "GET /v1/health": { status: 502, body: {} } }).fetchImpl).probe()).kind).toBe("unreachable");
    const aborting = createHrDocsClient(DEFAULT_HR_DOCS_URL, async () => {
      throw new DOMException("aborted", "AbortError");
    });
    expect((await aborting.probe()).kind).toBe("unreachable");
    const meTimesOut = createHrDocsClient(DEFAULT_HR_DOCS_URL, async (input) => {
      if (input.endsWith("/v1/health")) return new Response("{}", { status: 200 });
      throw new DOMException("aborted", "AbortError");
    });
    expect((await meTimesOut.probe()).kind).toBe("unreachable");
    const fiveHundred = recorder({ "GET /v1/health": { status: 200, body: {} }, "GET /v1/me": { status: 503, body: {} } });
    expect(await createHrDocsClient(DEFAULT_HR_DOCS_URL, fiveHundred.fetchImpl).probe()).toEqual({ kind: "service-error", status: 503 });
  });

  it("gives each probe request its own abort signal", async () => {
    const signals: (AbortSignal | null | undefined)[] = [];
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, async (input, init) => {
      signals.push(init?.signal);
      return new Response(JSON.stringify(input.endsWith("/v1/me") ? { csrf_token: "c" } : { ok: true }), { status: 200 });
    });
    await client.probe();
    expect(signals).toHaveLength(2);
    expect(signals[0]).not.toBe(signals[1]);
  });

  it("never sends a POST without a CSRF token: re-probes once, then asks to sign in again", async () => {
    const { calls, fetchImpl } = recorder({ "GET /v1/health": { status: 200, body: {} }, "GET /v1/me": { status: 401, body: { error: "not_signed_in" } } });
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl);
    await expect(client.requestAccess("d1", "key-12345678")).rejects.toMatchObject({ status: 401, message: /Sign in again/ });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(calls.filter((c) => c.path === "/v1/me")).toHaveLength(1);
  });

  it("re-probes for a token before the first POST when it has none yet", async () => {
    const { calls, fetchImpl } = recorder({ ...READY, "POST /v1/documents/d1/requests": { status: 201, body: { request_id: "r1" } } });
    await createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl).requestAccess("d1", "key-12345678");
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET /v1/health", "GET /v1/me", "POST /v1/documents/d1/requests"]);
    expect(calls[2].headers).toContain("X-CSRF-Token");
  });

  it("keeps the CSRF token when a later probe merely fails", async () => {
    let up = true;
    const calls: string[][] = [];
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, async (input, init) => {
      const path = new URL(input).pathname;
      calls.push(Object.keys((init?.headers as Record<string, string>) ?? {}));
      if (!up && path === "/v1/health") throw new TypeError("Failed to fetch");
      return new Response(JSON.stringify(path === "/v1/me" ? { csrf_token: "c" } : { request_id: "r1" }), { status: 200 });
    });
    await client.probe();
    up = false;
    expect((await client.probe()).kind).toBe("unreachable");
    up = true;
    await client.requestAccess("d1", "key-12345678");
    expect(calls.at(-1)).toContain("X-CSRF-Token");
  });

  it("reports a 401 during an action as status 401 (the page shows sign-in)", async () => {
    const { fetchImpl } = recorder({ ...READY, "POST /v1/documents/d1/requests": { status: 401, body: { error: "not_signed_in" } } });
    const client = createHrDocsClient(DEFAULT_HR_DOCS_URL, fetchImpl);
    await client.probe();
    await expect(client.requestAccess("d1", "key-12345678")).rejects.toMatchObject({ status: 401 });
  });
});

describe("HR documents: navigation", () => {
  it("hides active-only links from inactive accounts", async () => {
    const { isNavItemVisible } = await import("@/lib/permissions");
    const base = { id: "p", googleSubjectId: "g", email: "e@example.test", name: "n", image: null, roles: [], createdAt: "", updatedAt: "" };
    expect(isNavItemVisible({ ...base, active: true }, { activeOnly: true })).toBe(true);
    expect(isNavItemVisible({ ...base, active: false }, { activeOnly: true })).toBe(false);
    expect(isNavItemVisible({ ...base, active: false }, {})).toBe(true);
    expect(isNavItemVisible({ ...base, active: true, roles: ["HR"] }, { allowedRoles: ["HR"] })).toBe(true);
    expect(isNavItemVisible({ ...base, active: true }, { allowedRoles: ["HR"] })).toBe(false);
  });
});
