import type { Metadata } from "next";
import Link from "next/link";
import { Archive, ArchiveRestore, Mail, MailOpen } from "lucide-react";
import { BrandAccent } from "@/components/ui/BrandAccent";
import { requireHrLeadUser } from "@/lib/hrAccess";
import { listHrMessages, type HrMessage } from "@/lib/hrMessages";
import { HR_MESSAGE_CATEGORY_LABELS, HR_MESSAGE_CATEGORY_STYLES } from "@/lib/hrMessageCategories";
import { archiveHrMessage, markHrMessageRead } from "./actions";

export const metadata: Metadata = { title: "HR Messages" };

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

const actionButtonClass =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-orca-navy-800 transition hover:border-orca-navy-700 hover:bg-orca-navy-800/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500";

function MessageCard({ message }: { message: HrMessage }) {
  const unread = !message.readAt;
  return (
    <li className={`rounded-2xl border bg-surface p-4 ${unread ? "border-orca-gold-500/40" : "border-border"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${HR_MESSAGE_CATEGORY_STYLES[message.category]}`}
          >
            {HR_MESSAGE_CATEGORY_LABELS[message.category]}
          </span>
          {unread ? (
            <span className="inline-flex items-center rounded-full bg-orca-navy-900 px-2 py-0.5 text-[11px] font-medium text-white">
              New
            </span>
          ) : null}
        </div>
        <span className="text-xs text-muted-foreground">{formatDate(message.submittedAt)}</span>
      </div>

      {message.subject ? (
        <p className="mt-2 text-sm font-semibold text-orca-navy-900">{message.subject}</p>
      ) : null}
      <p className="mt-1 whitespace-pre-wrap text-sm text-orca-navy-800">{message.message}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <form action={markHrMessageRead.bind(null, message.id, unread)}>
          <button type="submit" className={actionButtonClass}>
            {unread ? <MailOpen className="h-3.5 w-3.5" aria-hidden="true" /> : <Mail className="h-3.5 w-3.5" aria-hidden="true" />}
            {unread ? "Mark read" : "Mark unread"}
          </button>
        </form>
        <form action={archiveHrMessage.bind(null, message.id, !message.archivedAt)}>
          <button type="submit" className={actionButtonClass}>
            {message.archivedAt ? (
              <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {message.archivedAt ? "Unarchive" : "Archive"}
          </button>
        </form>
      </div>
    </li>
  );
}

export default async function HrMessagesPage({
  searchParams,
}: PageProps<"/hr/messages">) {
  await requireHrLeadUser();
  const params = await searchParams;
  const showArchived = params.view === "archived";

  let messages: HrMessage[] | null = null;
  try {
    ({ messages } = await listHrMessages({ includeArchived: true }));
  } catch (error) {
    console.error("[hr] could not load messages", { error: String(error) });
  }

  const visible = messages?.filter((m) => !!m.archivedAt === showArchived) ?? null;
  const unreadCount = messages?.filter((m) => !m.archivedAt && !m.readAt).length ?? 0;

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-2xl font-semibold text-orca-navy-900 sm:text-3xl">HR Messages</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Anonymous messages from employees. There is no sender identity attached to any
          message — these can&apos;t be traced back to who sent them.
        </p>
        <BrandAccent className="mt-4" />
      </header>

      <nav className="flex gap-2 border-b border-border text-sm font-medium">
        <Link
          href="/hr/messages"
          className={`-mb-px border-b-2 px-3 py-2 ${!showArchived ? "border-orca-navy-900 text-orca-navy-900" : "border-transparent text-muted-foreground hover:text-orca-navy-800"}`}
        >
          Inbox{unreadCount > 0 ? ` (${unreadCount})` : ""}
        </Link>
        <Link
          href="/hr/messages?view=archived"
          className={`-mb-px border-b-2 px-3 py-2 ${showArchived ? "border-orca-navy-900 text-orca-navy-900" : "border-transparent text-muted-foreground hover:text-orca-navy-800"}`}
        >
          Archived
        </Link>
      </nav>

      {visible === null ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface/60 px-6 py-10 text-center">
          <p className="text-sm font-medium text-orca-navy-900">Messages couldn&apos;t be loaded</p>
          <p className="mt-1 text-xs text-muted-foreground">Try again in a moment.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface/60 px-6 py-10 text-center">
          <p className="text-sm font-medium text-orca-navy-900">
            {showArchived ? "No archived messages" : "No messages yet"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {showArchived ? "Archived messages will appear here." : "New anonymous messages will appear here."}
          </p>
        </div>
      ) : (
        <ul className="mt-4 space-y-3">
          {visible.map((message) => (
            <MessageCard key={message.id} message={message} />
          ))}
        </ul>
      )}
    </div>
  );
}
