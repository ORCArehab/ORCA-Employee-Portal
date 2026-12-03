/**
 * Sign-in handoff to the private HR documents service (designed by the identity agent; see the ORCA
 * HR docs pilot CONTRACT). The service can't run its own Google sign-in (Google refuses `.internal`
 * redirect URIs), so it sends the browser here with a `state`; the portal's server asks the ORCA
 * Backend API for a single-use, 60-second code bound to that state, and 303s the browser to the
 * service's callback. The ORCA user token and the portal's API key never leave the server; only the
 * short-lived code passes through the browser.
 */

/** The state the service generates: 32 random bytes, base64url, no padding. */
export const HANDOFF_STATE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
export const HANDOFF_CODE_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function isValidHandoffState(state: unknown): state is string {
  return typeof state === "string" && HANDOFF_STATE_PATTERN.test(state);
}

/** The service callback. `baseUrl` always comes from configuration, never from the request. */
export function handoffCallbackUrl(baseUrl: string, code: string, state: string): string {
  const url = new URL("/v1/auth/callback", baseUrl);
  url.searchParams.set("code", code);
  url.searchParams.set("state", state);
  return url.toString();
}

/** Where the employee page sends the browser to start signing in to the service. */
export function signInEntryUrl(baseUrl: string, returnTo: string, via: "portal" | "admin" = "portal"): string {
  const url = new URL("/v1/auth/sign-in", baseUrl);
  url.searchParams.set("return_to", returnTo);
  url.searchParams.set("via", via);
  return url.toString();
}
