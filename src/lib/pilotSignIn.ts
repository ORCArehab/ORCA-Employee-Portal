import "server-only";
import { OrcaApiError, orcaApiRequest } from "@/lib/orcaApi";
import { isPilotEmail, pilotSignInGate, type PilotGate } from "@/lib/pilotSignInGate";
import { toApiSession, toOrcaUser, type ApiSessionResponse, type SignInOutcome } from "@/lib/userRepository";

/**
 * HR docs PILOT sign-in (local only, synthetic people, no Google). See pilotSignInGate.ts for the
 * conditions; outside them this is never reachable. The pilot ORCA Backend API's DEV-ONLY
 * `POST /dev/identity/sessions` (this portal's key + a synthetic email) returns exactly what
 * `POST /v1/identity/sessions` does, so the rest of the session (roles, refresh, user token kept
 * server-side, the HR documents handoff) runs unchanged.
 */
export function pilotGate(): PilotGate {
  return pilotSignInGate(process.env, "CAREERS_API_URL");
}

export async function signInWithPilot(email: unknown): Promise<SignInOutcome> {
  const gate = pilotGate();
  if (!isPilotEmail(gate, email)) return { ok: false, reason: "disabled" };
  try {
    const response = await orcaApiRequest<ApiSessionResponse>("/dev/identity/sessions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: email.trim().toLowerCase() }),
    });
    if (!isPilotEmail(gate, response.person?.email)) return { ok: false, reason: "disabled" };
    return { ok: true, user: toOrcaUser(response.person, `pilot:${response.person.id}`, null), apiSession: toApiSession(response) };
  } catch (error) {
    if (error instanceof OrcaApiError && error.status === 403) return { ok: false, reason: "disabled" };
    console.error("[auth] pilot sign-in failed", { status: error instanceof OrcaApiError ? error.status : null });
    return { ok: false, reason: "unavailable" };
  }
}
