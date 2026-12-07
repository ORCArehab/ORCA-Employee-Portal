import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Contract-level check of GET /hr-documents/handoff with the ORCA API and session mocked.
vi.mock("server-only", () => ({}));
const user = { id: "p1", active: true, roles: [] as string[] };
const getCurrentUser = vi.fn();
vi.mock("@/lib/auth", () => ({ getCurrentUser: () => getCurrentUser() }));
const orcaApiRequestAsUser = vi.fn();
vi.mock("@/lib/orcaApi", async () => {
  class OrcaApiError extends Error {
    constructor(readonly status: number) {
      super(String(status));
    }
  }
  return { OrcaApiError, orcaApiRequestAsUser: (...a: unknown[]) => orcaApiRequestAsUser(...a) };
});

const { GET } = await import("@/app/(portal)/hr-documents/handoff/route");
const { OrcaApiError } = await import("@/lib/orcaApi");
const { NextRequest } = await import("next/server");

const STATE = "S".repeat(43);
const CODE = "C".repeat(43);
const call = (state: string) => GET(new NextRequest(`http://localhost:3000/hr-documents/handoff?state=${state}`));

describe("GET /hr-documents/handoff", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_ENABLED", "true");
    getCurrentUser.mockReset().mockResolvedValue(user);
    orcaApiRequestAsUser.mockReset();
  });

  it("is a 404 when the pilot is off, and never calls the API", async () => {
    for (const value of ["", "false", "1"]) {
      vi.stubEnv("NEXT_PUBLIC_HR_DOCS_ENABLED", value);
      const res = await call(STATE);
      expect(res.status).toBe(404);
      expect(res.headers.get("location")).toBeNull();
    }
    expect(orcaApiRequestAsUser).not.toHaveBeenCalled();
    expect(getCurrentUser).not.toHaveBeenCalled();
  });

  it("is a 503 in production when NEXT_PUBLIC_HR_DOCS_URL is unset, and never calls the API", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_URL", "");
    expect((await call(STATE)).status).toBe(503);
    expect(orcaApiRequestAsUser).not.toHaveBeenCalled();
    vi.stubEnv("NEXT_PUBLIC_HR_DOCS_URL", "https://hrdocs.orcarehab.com:8443");
    orcaApiRequestAsUser.mockResolvedValue({ code: CODE, expiresAt: "2026-12-02T12:01:00Z" });
    expect((await call(STATE)).headers.get("location")).toBe(`https://hrdocs.orcarehab.com:8443/v1/auth/callback?code=${CODE}&state=${STATE}`);
    quiet.mockRestore();
  });

  it("asks the API for a code bound to the state and 303s to the fixed service callback", async () => {
    orcaApiRequestAsUser.mockResolvedValue({ code: CODE, expiresAt: "2026-12-02T12:01:00Z" });
    const res = await call(STATE);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`https://hr-pilot.orca.internal:8443/v1/auth/callback?code=${CODE}&state=${STATE}`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    const [path, init] = orcaApiRequestAsUser.mock.calls[0];
    expect(path).toBe("/v1/identity/handoffs");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ audience: "hrdocs", state: STATE });
  });

  it("treats an API 401 as signed out and resumes the handoff after sign-in", async () => {
    orcaApiRequestAsUser.mockRejectedValue(new OrcaApiError(401));
    const res = await call(STATE);
    const loc = new URL(res.headers.get("location")!);
    expect(loc.pathname).toBe("/sign-in");
    expect(loc.searchParams.get("callbackUrl")).toBe(`/hr-documents/handoff?state=${STATE}`);
  });

  it("sends a signed-out visitor to sign-in without calling the API", async () => {
    getCurrentUser.mockResolvedValue(null);
    const res = await call(STATE);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
    expect(orcaApiRequestAsUser).not.toHaveBeenCalled();
  });

  it("refuses a malformed state or code", async () => {
    expect(new URL((await call("bad")).headers.get("location")!).search).toBe("?signin=invalid");
    expect(orcaApiRequestAsUser).not.toHaveBeenCalled();
    orcaApiRequestAsUser.mockResolvedValue({ code: "short" });
    expect(new URL((await call(STATE)).headers.get("location")!).search).toBe("?signin=failed");
    orcaApiRequestAsUser.mockRejectedValue(new OrcaApiError(500));
    expect(new URL((await call(STATE)).headers.get("location")!).search).toBe("?signin=failed");
  });
});
