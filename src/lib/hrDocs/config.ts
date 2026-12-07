import { parseServiceBase, type ServiceBase } from "./model";

/**
 * The HR documents pilot is off unless NEXT_PUBLIC_HR_DOCS_ENABLED=true, so the nav item and page
 * appear only where the pilot is run (locally, on the VPN). NEXT_PUBLIC_HR_DOCS_URL overrides the
 * service's address; it's an address, not a secret.
 */
export function isHrDocsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_HR_DOCS_ENABLED === "true";
}

/** The service's address, or a configuration error (logged) when NEXT_PUBLIC_HR_DOCS_URL is set but invalid. */
export function hrDocsServiceBase(): ServiceBase {
  const base = parseServiceBase(process.env.NEXT_PUBLIC_HR_DOCS_URL, { production: process.env.NODE_ENV === "production" });
  if (!base.ok) console.error(`[hr-documents] configuration error: ${base.error}`);
  return base;
}
