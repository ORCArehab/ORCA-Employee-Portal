import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { HrDocsConfigError, HrDocuments } from "@/components/hrDocs/HrDocuments";
import { BrandAccent } from "@/components/ui/BrandAccent";
import { getCurrentUser } from "@/lib/auth";
import { hrDocsServiceBase, isHrDocsEnabled } from "@/lib/hrDocs/config";
import { isActiveUser } from "@/lib/permissions";

export const metadata: Metadata = { title: "HR Documents" };

const SIGN_IN_NOTICES: Record<string, string> = {
  invalid: "That sign-in link wasn't valid. Start again with Sign in to HR documents.",
  failed: "Signing in to HR documents didn't work just now. Please try again.",
};

/**
 * HR documents (licenses), pilot. The page is a shell: the list, uploads, access requests and views
 * all run in the browser against the private service on ORCA's office server (VPN only). This
 * server never handles the documents.
 */
export default async function HrDocumentsPage({ searchParams }: PageProps<"/hr-documents">) {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in");
  if (!isActiveUser(user) || !isHrDocsEnabled()) notFound();
  const { signin } = await searchParams;
  const base = hrDocsServiceBase();

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-2xl font-semibold text-orca-navy-900 sm:text-3xl">HR Documents</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your licenses, kept on ORCA&apos;s office server rather than in the cloud. Upload a PDF here. To view one, request
          access; once HR approves it with their security key you can open it for 5 minutes. Pilot: available only on
          the ORCA VPN.
        </p>
        <BrandAccent className="mt-4" />
      </header>
      {base.ok ? (
        <HrDocuments
          baseUrl={base.baseUrl}
          signInNotice={typeof signin === "string" ? (SIGN_IN_NOTICES[signin] ?? null) : null}
        />
      ) : (
        <HrDocsConfigError message={base.error} />
      )}
    </div>
  );
}
