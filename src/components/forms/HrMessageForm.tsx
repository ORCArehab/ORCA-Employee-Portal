"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import { sendAnonymousHrMessage, type HrMessageFormState } from "@/app/(portal)/forms/hr-message/actions";
import { HR_MESSAGE_CATEGORIES, HR_MESSAGE_CATEGORY_LABELS } from "@/lib/hrMessageCategories";

const initialState: HrMessageFormState = { status: "idle" };

const fieldClass =
  "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-orca-navy-900 focus-visible:border-orca-navy-800/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500";

export function HrMessageForm() {
  const [state, formAction, isPending] = useActionState(sendAnonymousHrMessage, initialState);
  const [dismissed, setDismissed] = useState(false);
  // A fresh "sent" result (even a repeat one, after "Send another message") un-dismisses the
  // confirmation — set during render rather than an effect, since it's adjusting state in
  // response to a prop/state change, not synchronizing with an external system.
  const [prevState, setPrevState] = useState(state);
  if (state !== prevState) {
    setPrevState(state);
    if (state.status === "sent") setDismissed(false);
  }

  if (state.status === "sent" && !dismissed) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-6 text-center">
        <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-600" aria-hidden="true" />
        <p className="mt-3 text-sm font-semibold text-orca-navy-900">Your message was sent to HR.</p>
        <p className="mt-1 text-sm text-muted-foreground">
          It isn&apos;t linked to your name or account — HR has no way to tell who sent it.
        </p>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-orca-navy-900 transition hover:border-orca-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500"
        >
          Send another message
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-4 rounded-2xl border border-border bg-surface p-5">
      <div>
        <label htmlFor="category" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Category
        </label>
        <select id="category" name="category" required defaultValue="" className={`mt-1.5 ${fieldClass}`}>
          <option value="" disabled>
            Choose one...
          </option>
          {HR_MESSAGE_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {HR_MESSAGE_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label htmlFor="subject" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Subject <span className="font-normal normal-case text-muted-foreground">(optional)</span>
        </label>
        <input id="subject" name="subject" type="text" maxLength={200} className={`mt-1.5 ${fieldClass}`} />
      </div>

      <div>
        <label htmlFor="message" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Message
        </label>
        <textarea
          id="message"
          name="message"
          required
          rows={6}
          maxLength={5000}
          placeholder="Share as much detail as you're comfortable with."
          className={`mt-1.5 resize-y ${fieldClass}`}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-orca-navy-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-orca-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500 disabled:opacity-70"
        >
          {isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
          Send to HR
        </button>
        {state.status === "error" ? <p className="text-sm text-red-700">{state.message}</p> : null}
      </div>
    </form>
  );
}
