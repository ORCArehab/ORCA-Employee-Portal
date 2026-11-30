/** Mirrors HR_MESSAGE_CATEGORIES in the ORCA Careers API (src/hrMessages/repository.ts). */
export const HR_MESSAGE_CATEGORIES = ["general", "workplace_concern", "policy_question", "harassment_safety", "other"] as const;

export type HrMessageCategory = (typeof HR_MESSAGE_CATEGORIES)[number];

export const HR_MESSAGE_CATEGORY_LABELS: Record<HrMessageCategory, string> = {
  general: "General feedback",
  workplace_concern: "Workplace concern",
  policy_question: "Policy question",
  harassment_safety: "Harassment or safety",
  other: "Other",
};

export const HR_MESSAGE_CATEGORY_STYLES: Record<HrMessageCategory, string> = {
  general: "bg-orca-sky-050 text-orca-navy-800 ring-orca-sky-500/30",
  workplace_concern: "bg-orca-gold-050 text-orca-navy-800 ring-orca-gold-500/40",
  policy_question: "bg-blue-50 text-blue-800 ring-blue-500/30",
  harassment_safety: "bg-red-50 text-red-800 ring-red-500/30",
  other: "bg-slate-100 text-slate-600 ring-slate-400/30",
};

export function isHrMessageCategory(value: unknown): value is HrMessageCategory {
  return typeof value === "string" && (HR_MESSAGE_CATEGORIES as readonly string[]).includes(value);
}
