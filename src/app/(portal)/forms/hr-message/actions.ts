"use server";

import { isHrMessageCategory } from "@/lib/hrMessageCategories";
import { submitHrMessage } from "@/lib/hrMessages";

export type HrMessageFormState = { status: "idle" | "sent" | "error"; message?: string };

const MAX_MESSAGE = 5000;
const MAX_SUBJECT = 200;

/**
 * Deliberately never looks up or passes along who's signed in — only the three
 * fields below ever reach the ORCA Careers API. See "Anonymous HR messages" in
 * the ORCA Careers API's README for why that's the whole point of this form.
 */
export async function sendAnonymousHrMessage(
  _previous: HrMessageFormState,
  formData: FormData,
): Promise<HrMessageFormState> {
  const category = formData.get("category");
  const subject = String(formData.get("subject") ?? "").trim().slice(0, MAX_SUBJECT);
  const message = String(formData.get("message") ?? "").trim().slice(0, MAX_MESSAGE);

  if (!isHrMessageCategory(category)) {
    return { status: "error", message: "Choose a category." };
  }
  if (!message) {
    return { status: "error", message: "Enter a message before sending." };
  }

  try {
    await submitHrMessage({ category, subject, message });
  } catch (error) {
    console.error("[forms] anonymous HR message failed to send", { error: String(error) });
    return { status: "error", message: "Couldn't send your message. Please try again." };
  }

  return { status: "sent" };
}
