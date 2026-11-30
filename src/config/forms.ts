import {
  ClipboardCheck,
  CalendarDays,
  UserPen,
  LifeBuoy,
  FileWarning,
  Laptop,
  VenetianMask,
} from "lucide-react";
import type { PortalForm } from "@/types/portal";

/**
 * Employee forms. Cards on the dashboard and /forms are generated from this
 * list. Most link out to a Google Form — to activate one, paste its Google
 * Form URL into `href`; until then it renders as "Link coming soon" rather
 * than a broken link. A relative `href` (like the anonymous HR message form)
 * opens in the portal instead of a new tab — see FormCard.
 */
export const portalForms: PortalForm[] = [
  {
    id: "anonymous-hr-message",
    name: "Message HR Anonymously",
    description: "Share feedback or a concern with HR without identifying yourself.",
    icon: VenetianMask,
    accent: "gold",
    // Waiting on the ORCA Careers API's hr-messages endpoints to reach production
    // (currently on the API's `dev` branch only). Re-add once that's deployed.
    // href: "/forms/hr-message",
  },
  {
    id: "technical-readiness",
    name: "Technical Readiness",
    description: "Complete the technical readiness form.",
    href: "https://docs.google.com/forms/d/e/1FAIpQLSfUKDenCwSFBKkSUaH1N050wI1FhW_n4g9tis6ZYxWBzevRWA/viewform?usp=header",
    icon: ClipboardCheck,
    accent: "navy",
  },
  {
    id: "time-off",
    name: "Request Time Off",
    description: "Submit a time-off request.",
    icon: CalendarDays,
    accent: "sky",
    // href: "https://forms.gle/...",
  },
  {
    id: "update-employee-info",
    name: "Update Employee Information",
    description: "Update your contact or personal details on file.",
    icon: UserPen,
    accent: "navy",
  },
  {
    id: "it-support-request",
    name: "IT Support Request",
    description: "Report a technical problem or request IT help.",
    icon: LifeBuoy,
    accent: "gold",
  },
  {
    id: "incident-report",
    name: "Incident Report",
    description: "Report a workplace incident.",
    icon: FileWarning,
    accent: "gold",
  },
  {
    id: "equipment-request",
    name: "Equipment Request",
    description: "Request equipment or supplies.",
    href: "https://docs.google.com/forms/d/e/1FAIpQLScZeFjLMOjWJHatOJ1kDhCe7OmxqIBs9C95Dv8-1F-28qYLig/viewform?usp=header",
    icon: Laptop,
    accent: "sky",
  },
];
