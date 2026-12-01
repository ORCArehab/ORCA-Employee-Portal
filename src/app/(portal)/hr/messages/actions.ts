"use server";

import { revalidatePath } from "next/cache";
import { requireHrLeadUser } from "@/lib/hrAccess";
import { setHrMessageFlags } from "@/lib/hrMessages";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function updateFlags(id: string, flags: { read?: boolean; archived?: boolean }) {
  // Server Actions are reachable by direct POST, so authorize here too — not just on the page.
  await requireHrLeadUser();
  if (!UUID.test(id)) return;

  try {
    await setHrMessageFlags(id, flags);
  } catch (error) {
    console.error("[hr] message flag update failed", { id, error: String(error) });
    return;
  }
  revalidatePath("/hr/messages");
}

export async function markHrMessageRead(id: string, read: boolean) {
  await updateFlags(id, { read });
}

export async function archiveHrMessage(id: string, archived: boolean) {
  await updateFlags(id, { archived });
}
