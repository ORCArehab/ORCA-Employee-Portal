import { describe, expect, it } from "vitest";
import { primaryNav } from "@/config/nav";
import { isNavItemVisible } from "@/lib/permissions";
import type { OrcaUser, PortalRole } from "@/types/user";

const user = (roles: PortalRole[]): OrcaUser => ({
  id: "p1", googleSubjectId: "s1", email: "someone@example.test", name: "Someone", image: null, roles, active: true, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});
const operations = primaryNav.find((i) => i.id === "operations")!;

describe("Operations in the sidebar", () => {
  it("links to ORCA Admin as another app", () => {
    expect(operations.href).toBe("https://admin.orcarehab.com");
    expect(operations.external).toBe(true);
  });

  it("is shown to admin staff only", () => {
    for (const r of ["ADMIN", "HR", "HIM"] as PortalRole[]) expect(isNavItemVisible(user([r]), operations)).toBe(true);
    for (const roles of [[], ["PROVIDER"], ["SCRIBE"], ["IT"], ["HR_LEAD"]] as PortalRole[][]) expect(isNavItemVisible(user(roles), operations)).toBe(false);
  });
});
