import type { Metadata } from "next";
import Image from "next/image";
import { siGoogle } from "simple-icons";
import { signIn } from "@/auth";
import { BrandAccent } from "@/components/ui/BrandAccent";
import { pilotGate } from "@/lib/pilotSignIn";
import { PILOT_PROVIDER_ID } from "@/lib/pilotSignInGate";

export const metadata: Metadata = { title: "Sign In" };

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  const params = await searchParams;
  const rawCallbackUrl = params.callbackUrl;
  const callbackUrl =
    typeof rawCallbackUrl === "string" && rawCallbackUrl.startsWith("/")
      ? rawCallbackUrl
      : "/";
  const pilot = pilotGate();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
        <h1>
          <Image
            src="/brand/orca-lockup.png"
            alt="ORCA Rehab"
            width={1030}
            height={314}
            className="mx-auto h-16 w-auto object-contain"
            priority
          />
        </h1>
        <p className="mt-3 text-sm text-muted-foreground">Employee Portal</p>
        <BrandAccent className="mx-auto mt-4" />

        <form
          className="mt-8"
          action={async () => {
            "use server";
            await signIn("google", { redirectTo: callbackUrl });
          }}
        >
          <button
            type="submit"
            className="flex w-full items-center justify-center gap-3 rounded-xl border border-border bg-white px-4 py-3 text-sm font-medium text-orca-navy-900 shadow-sm transition hover:border-orca-navy-800/30 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
              <path fill={`#${siGoogle.hex}`} d={siGoogle.path} />
            </svg>
            Continue with Google
          </button>
        </form>

        <p className="mt-6 text-xs text-muted-foreground">
          Sign in with your ORCA Rehab Google Workspace account.
        </p>

        {pilot.enabled && (
          <form
            className="mt-6 rounded-xl border border-dashed border-orca-gold-500 bg-orca-gold-050 p-4 text-left"
            data-testid="pilot-signin-form"
            action={async (formData: FormData) => {
              "use server";
              await signIn(PILOT_PROVIDER_ID, { email: String(formData.get("email") ?? ""), redirectTo: callbackUrl });
            }}
          >
            <p className="text-xs font-semibold uppercase tracking-wide text-orca-navy-900">HR docs pilot · local only</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Synthetic @{pilot.emailDomain} accounts on the pilot ORCA API. Not available in production.
            </p>
            <input
              name="email"
              type="email"
              required
              placeholder={`someone@${pilot.emailDomain}`}
              data-testid="pilot-signin-email"
              className="mt-3 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              data-testid="pilot-signin-submit"
              className="mt-2 w-full rounded-lg bg-orca-navy-900 px-3 py-2 text-sm font-medium text-white"
            >
              Pilot sign-in
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
