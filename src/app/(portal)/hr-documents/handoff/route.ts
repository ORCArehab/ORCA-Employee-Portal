import { NextResponse, type NextRequest } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { HANDOFF_CODE_PATTERN, handoffCallbackUrl, isValidHandoffState } from "@/lib/hrDocs/handoff";
import { hrDocsServiceBase, isHrDocsEnabled } from "@/lib/hrDocs/config";
import { OrcaApiError, orcaApiRequestAsUser } from "@/lib/orcaApi";

/**
 * GET /hr-documents/handoff?state=… : the HR documents service sends the browser here to sign in.
 * Asks the ORCA API (server to server, with this portal's key and the employee's user token) for a
 * one-time code bound to `state`, then sends the browser to the service's callback with it. The code
 * is never logged; the redirect target is fixed by configuration.
 */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

function redirect(url: string | URL) {
  return NextResponse.redirect(url, { status: 303, headers: NO_STORE });
}

export async function GET(request: NextRequest) {
  // The pilot is off: this route doesn't exist (and never asks the ORCA API for anything).
  if (!isHrDocsEnabled()) return new NextResponse("Not found", { status: 404, headers: NO_STORE });
  // A set-but-invalid service address is a visible configuration error, never a fallback.
  const base = hrDocsServiceBase();
  if (!base.ok) return new NextResponse("HR documents isn't configured correctly. Tell IT.", { status: 503, headers: NO_STORE });

  const state = request.nextUrl.searchParams.get("state");
  const page = new URL("/hr-documents", request.nextUrl.origin);
  if (!isValidHandoffState(state)) {
    page.searchParams.set("signin", "invalid");
    return redirect(page);
  }

  const signIn = new URL("/sign-in", request.nextUrl.origin);
  signIn.searchParams.set("callbackUrl", `/hr-documents/handoff?state=${state}`);

  const user = await getCurrentUser();
  if (!user || !user.active) return redirect(signIn);

  let code: unknown;
  try {
    ({ code } = await orcaApiRequestAsUser<{ code?: unknown }>("/v1/identity/handoffs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audience: "hrdocs", state }),
    }));
  } catch (error) {
    if (error instanceof OrcaApiError && error.status === 401) return redirect(signIn);
    console.error("[hr-documents] handoff failed", { status: error instanceof OrcaApiError ? error.status : null });
    page.searchParams.set("signin", "failed");
    return redirect(page);
  }
  if (typeof code !== "string" || !HANDOFF_CODE_PATTERN.test(code)) {
    console.error("[hr-documents] handoff returned no usable code");
    page.searchParams.set("signin", "failed");
    return redirect(page);
  }

  return redirect(handoffCallbackUrl(base.baseUrl, code, state));
}
