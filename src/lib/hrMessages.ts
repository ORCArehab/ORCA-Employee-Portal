import "server-only";
import type { HrMessageCategory } from "@/lib/hrMessageCategories";
import { orcaApiRequestAsUser } from "@/lib/orcaApi";

/**
 * HR message routes of the ORCA Careers API. Submitting (any signed-in employee) is
 * POST /v1/my/hr-messages; viewing and triaging (HR/ADMIN) is /v1/hr-messages. The API
 * itself never stores or returns a sender identity — there isn't one to send here, by
 * design. See "Anonymous HR messages" in the ORCA Careers API's README.
 */

export interface HrMessage {
  id: string;
  category: HrMessageCategory;
  subject: string | null;
  message: string;
  submittedAt: string;
  readAt: string | null;
  archivedAt: string | null;
}

export function submitHrMessage(input: { category: HrMessageCategory; subject: string; message: string }) {
  return orcaApiRequestAsUser<{ id: string; submittedAt: string }>("/v1/my/hr-messages", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: input.category, subject: input.subject || undefined, message: input.message }),
  });
}

export function listHrMessages(opts: { includeArchived?: boolean } = {}) {
  const params = opts.includeArchived ? "?include_archived=true" : "";
  return orcaApiRequestAsUser<{ messages: HrMessage[] }>(`/v1/hr-messages${params}`);
}

export function setHrMessageFlags(id: string, flags: { read?: boolean; archived?: boolean }) {
  return orcaApiRequestAsUser<{ ok: true }>(`/v1/hr-messages/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(flags),
  });
}
