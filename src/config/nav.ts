import {
  LayoutDashboard,
  LayoutGrid,
  BookOpen,
  ClipboardList,
  MapPin,
  Users,
  LifeBuoy,
  UserSearch,
  CalendarDays,
  Building2,
  HardDrive,
  MessageSquareWarning,
  FileLock2,
  Activity,
} from "lucide-react";
import type { NavItem } from "@/types/portal";
import { isHrDocsEnabled } from "@/lib/hrDocs/config";
import { OPERATIONS_APP_URL } from "@/config/apps";

export const primaryNav: NavItem[] = [
  { id: "dashboard", label: "Dashboard", href: "/", icon: LayoutDashboard },
  { id: "my-schedule", label: "My Schedule", href: "/my-schedule", icon: CalendarDays, allowedRoles: ["PROVIDER"] },
  { id: "my-facilities", label: "My Facilities", href: "/my-facilities", icon: Building2, allowedRoles: ["PROVIDER"] },
  { id: "apps", label: "Apps", href: "/apps", icon: LayoutGrid },
  { id: "resources", label: "Resources", href: "/resources", icon: BookOpen },
  { id: "shared-drive", label: "Shared Drive", href: "/shared-drive", icon: HardDrive },
  // HR documents pilot: every active employee, only where the pilot is switched on (VPN-only service).
  ...(isHrDocsEnabled()
    ? [{ id: "hr-documents", label: "HR Documents", href: "/hr-documents", icon: FileLock2, activeOnly: true } satisfies NavItem]
    : []),
  { id: "forms", label: "Forms", href: "/forms", icon: ClipboardList },
  { id: "facilities", label: "Facilities", href: "/facilities", icon: MapPin },
  { id: "directory", label: "Directory", href: "/directory", icon: Users },
  { id: "it-support", label: "IT Support", href: "/it-support", icon: LifeBuoy },
  {
    id: "applicants",
    label: "Applicants",
    href: "/hr/applicants",
    icon: UserSearch,
    allowedRoles: ["HR", "ADMIN"],
  },
  {
    // ORCA Admin, the same app as the Operations card on Apps; it checks access itself.
    id: "operations",
    label: "Operations",
    href: OPERATIONS_APP_URL,
    icon: Activity,
    allowedRoles: ["ADMIN", "HR", "HIM"],
    external: true,
  },
  {
    id: "hr-messages",
    label: "HR Messages",
    href: "/hr/messages",
    icon: MessageSquareWarning,
    allowedRoles: ["HR_LEAD"],
  },
];
