import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { canManageApplicants, canManageHrMessages } from "@/lib/permissions";

/**
 * Gate for applicant pages, actions, and routes. Signed-out users go to sign-in;
 * signed-in employees without HR access get a 404, so that area's
 * existence isn't confirmed to them.
 */
export async function requireHrUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canManageApplicants(user)) notFound();
  return user;
}

/**
 * Gate for the anonymous HR messages page and its actions. Deliberately separate from
 * requireHrUser: HR_LEAD only, not HR/ADMIN — see canManageHrMessages.
 */
export async function requireHrLeadUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!canManageHrMessages(user)) notFound();
  return user;
}
