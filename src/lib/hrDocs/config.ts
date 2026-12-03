import { resolveBaseUrl } from "./model";

/**
 * The HR documents pilot is off unless NEXT_PUBLIC_HR_DOCS_ENABLED=true, so the nav item and page
 * appear only where the pilot is run (locally, on the VPN). NEXT_PUBLIC_HR_DOCS_URL overrides the
 * service's address; it's an address, not a secret.
 */
export function isHrDocsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_HR_DOCS_ENABLED === "true";
}

export function hrDocsBaseUrl(): string {
  return resolveBaseUrl(process.env.NEXT_PUBLIC_HR_DOCS_URL);
}
