import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft, VenetianMask } from "lucide-react";
import { BrandAccent } from "@/components/ui/BrandAccent";
import { HrMessageForm } from "@/components/forms/HrMessageForm";

export const metadata: Metadata = { title: "Message HR Anonymously" };

export default function HrMessagePage() {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/forms"
        className="inline-flex items-center gap-1 text-sm font-medium text-orca-navy-700 hover:text-orca-navy-900"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        Back to Forms
      </Link>

      <header className="mb-6 mt-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orca-gold-050 text-orca-gold-500">
            <VenetianMask className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="font-serif text-2xl font-semibold text-orca-navy-900 sm:text-3xl">
            Message HR Anonymously
          </h1>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Share feedback, a question, or a concern with HR. This message isn&apos;t linked to your
          name, email, or account in any way — HR sees only what you write below.
        </p>
        <BrandAccent className="mt-4" />
      </header>

      <HrMessageForm />
    </div>
  );
}
