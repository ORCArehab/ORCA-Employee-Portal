"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Clock, ExternalLink, FileText, Loader2, LogIn, RefreshCw, ShieldAlert, Upload, WifiOff } from "lucide-react";
import { createHrDocsClient, HrDocsError } from "@/lib/hrDocs/client";
import {
  checkUpload,
  documentState,
  formatCountdown,
  formatDateTime,
  viewUrl,
  type Connection,
  type DocumentState,
  type HrDocument,
} from "@/lib/hrDocs/model";

const PENDING_POLL_MS = 10_000;

const SIGNED_OUT: Connection = { kind: "signed-out" };

/**
 * The employee's HR documents (licenses). Everything here runs in the browser and talks straight to
 * the private service at `baseUrl` (on the office server, VPN only). Uploads and views never pass
 * through the portal's server.
 */
export function HrDocuments({ baseUrl, signInNotice }: { baseUrl: string; signInNotice: string | null }) {
  const client = useMemo(() => createHrDocsClient(baseUrl), [baseUrl]);
  const [connection, setConnection] = useState<Connection>({ kind: "checking" });
  const [docs, setDocs] = useState<HrDocument[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Each refresh gets a sequence number; only the latest may write state. Background refreshes are
  // skipped while one is in flight; refreshes after an action ("force") supersede it.
  const seq = useRef(0);
  const inFlight = useRef(false);

  const signedOut = useCallback(() => {
    seq.current += 1; // anything still in flight is now stale
    inFlight.current = false;
    setConnection(SIGNED_OUT);
    setDocs(null);
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      if (inFlight.current && !force) return;
      const mine = ++seq.current;
      inFlight.current = true;
      setNow(Date.now());
      try {
        const c = await client.probe();
        if (mine !== seq.current) return;
        setConnection(c);
        if (c.kind !== "ready") {
          setDocs(null);
          return;
        }
        try {
          const list = await client.listDocuments();
          if (mine !== seq.current) return;
          setNow(Date.now());
          setDocs(list);
          setError(null);
        } catch (e) {
          if (mine !== seq.current) return;
          if (e instanceof HrDocsError && e.status === 401) return signedOut();
          setError(e instanceof HrDocsError ? e.message : "Your documents couldn't be loaded.");
        }
      } finally {
        if (mine === seq.current) inFlight.current = false;
      }
    },
    [client, signedOut],
  );

  /** Runs an action; a 401 moves the page to signed-out (so Sign in appears), then the error is shown. */
  const act = useCallback(
    async (action: () => Promise<void>) => {
      try {
        await action();
      } catch (e) {
        if (e instanceof HrDocsError && e.status === 401) signedOut();
        throw e;
      }
      await refresh(true);
    },
    [refresh, signedOut],
  );

  useEffect(() => {
    // Initial load: probe the service and fetch the list.
    void refresh(true);
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  const states = useMemo(
    () => (docs ?? []).map((d) => [d, documentState(d.latestRequest, now)] as const),
    [docs, now],
  );
  const anyPending = states.some(([, s]) => s.kind === "pending");
  const anyApproved = states.some(([, s]) => s.kind === "approved");

  // Countdown tick while something is open; poll while something is waiting for HR (not while hidden).
  useEffect(() => {
    if (!anyApproved) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [anyApproved]);
  useEffect(() => {
    if (!anyPending) return;
    const t = setInterval(() => {
      if (!document.hidden) void refresh();
    }, PENDING_POLL_MS);
    return () => clearInterval(t);
  }, [anyPending, refresh]);

  // When a countdown runs out, ask the service for the real state.
  const hadApproved = useRef(false);
  useEffect(() => {
    if (hadApproved.current && !anyApproved) void refresh(true);
    hadApproved.current = anyApproved;
  }, [anyApproved, refresh]);

  return (
    <div className="space-y-6">
      {signInNotice && <Notice tone="warn">{signInNotice}</Notice>}
      <ConnectionPanel connection={connection} signInUrl={client.signInUrl(currentPageUrl())} onRetry={() => void refresh(true)} />

      {connection.kind === "ready" && (
        <>
          <UploadForm onUpload={(file, label) => act(() => client.upload(file, label))} />
          {error && <Notice tone="warn">{error}</Notice>}
          <DocumentList
            states={states}
            loading={docs === null && !error}
            baseUrl={baseUrl}
            onRequest={(documentId, key) => act(() => client.requestAccess(documentId, key))}
          />
        </>
      )}
    </div>
  );
}

/** Shown instead of the page when NEXT_PUBLIC_HR_DOCS_URL is set but invalid. */
export function HrDocsConfigError({ message }: { message: string }) {
  return (
    <section className="rounded-2xl border border-orca-gold-500/40 bg-orca-gold-050 p-5" data-testid="hrdocs-config-error" role="alert">
      <p className="flex items-center gap-2 text-sm font-semibold text-orca-navy-900">
        <ShieldAlert className="h-4 w-4 text-orca-gold-500" aria-hidden="true" /> HR documents isn&apos;t set up correctly
      </p>
      <p className="mt-2 text-sm text-muted-foreground">{message} This is a setup problem: tell IT.</p>
    </section>
  );
}

function currentPageUrl(): string {
  if (typeof window === "undefined") return "";
  return `${window.location.origin}/hr-documents`;
}

function ConnectionPanel({
  connection,
  signInUrl,
  onRetry,
}: {
  connection: Connection;
  signInUrl: string;
  onRetry: () => void;
}) {
  const retry = (
    <button type="button" onClick={onRetry} className={buttonQuiet} data-testid="hrdocs-retry">
      <RefreshCw className="h-4 w-4" aria-hidden="true" /> Check again
    </button>
  );
  const body = (() => {
    switch (connection.kind) {
      case "checking":
        return (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Connecting to the HR documents service…
          </p>
        );
      case "unreachable":
        return (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-orca-navy-900">
              <WifiOff className="h-4 w-4 text-orca-gold-500" aria-hidden="true" /> Can&apos;t reach the HR documents service
            </p>
            <p className="text-sm text-muted-foreground">
              Can&apos;t reach the HR documents service: VPN off, or this device doesn&apos;t trust it yet. Ask IT if the VPN is on.
            </p>
            {retry}
          </div>
        );
      case "service-error":
        return (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-orca-navy-900">
              <ShieldAlert className="h-4 w-4 text-orca-gold-500" aria-hidden="true" /> The HR documents service had a problem
            </p>
            <p className="text-sm text-muted-foreground">
              You&apos;re connected, but the service answered with an error ({connection.status}). Try again in a moment; if it
              keeps happening, tell IT.
            </p>
            {retry}
          </div>
        );
      case "refused":
        return (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-orca-navy-900">
              <ShieldAlert className="h-4 w-4 text-orca-gold-500" aria-hidden="true" /> The HR documents service refused this page
            </p>
            <p className="text-sm text-muted-foreground">
              You&apos;re on the VPN and the service answered, but it doesn&apos;t accept requests from this address. This is
              a setup problem, not something you did: tell IT.
            </p>
            {retry}
          </div>
        );
      case "signed-out":
        return (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-orca-navy-900">Connected. Sign in to HR documents to continue.</p>
            <p className="text-sm text-muted-foreground">
              You&apos;ll be passed through the portal&apos;s sign-in and brought back here.
            </p>
            <a href={signInUrl} className={buttonPrimary} data-testid="hrdocs-signin">
              <LogIn className="h-4 w-4" aria-hidden="true" /> Sign in to HR documents
            </a>
          </div>
        );
      case "deactivated":
        return (
          <p className="text-sm text-orca-navy-900">
            Your account isn&apos;t active for HR documents. If you think that&apos;s wrong, contact HR.
          </p>
        );
      case "ready":
        return (
          <p className="text-sm text-muted-foreground">
            Connected to ORCA&apos;s office server over the VPN{connection.displayName ? ` as ${connection.displayName}` : ""}.
          </p>
        );
    }
  })();
  return (
    <section
      className="rounded-2xl border border-border bg-surface p-5"
      data-testid="hrdocs-connection"
      data-state={connection.kind}
      aria-live="polite"
    >
      {body}
    </section>
  );
}

function UploadForm({ onUpload }: { onUpload: (file: File, label: string) => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="rounded-2xl border border-border bg-surface p-5">
      <h2 className="text-base font-semibold text-orca-navy-900">Upload a license</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        PDF only, up to 10 MB. It goes straight from this browser to ORCA&apos;s office server.
      </p>
      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file) return;
          const problem = checkUpload(file);
          if (problem) {
            setMessage({ tone: "warn", text: problem });
            return;
          }
          setBusy(true);
          setMessage(null);
          try {
            await onUpload(file, label.trim());
            setMessage({ tone: "ok", text: "Uploaded." });
            setFile(null);
            setLabel("");
            if (inputRef.current) inputRef.current.value = "";
          } catch (err) {
            setMessage({ tone: "warn", text: err instanceof HrDocsError ? err.message : "The upload didn't go through." });
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="flex-1 text-sm">
          <span className="mb-1 block font-medium text-orca-navy-900">PDF file</span>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            data-testid="hrdocs-file-input"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm text-orca-navy-800 file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5"
          />
        </label>
        <label className="flex-1 text-sm">
          <span className="mb-1 block font-medium text-orca-navy-900">Label (optional)</span>
          <input
            type="text"
            value={label}
            maxLength={120}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. State license"
            data-testid="hrdocs-label-input"
            className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
          />
        </label>
        <button type="submit" disabled={!file || busy} className={buttonPrimary} data-testid="hrdocs-upload-submit">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
          Upload
        </button>
      </form>
      {message && (
        <p
          className={`mt-3 text-sm ${message.tone === "ok" ? "text-emerald-700" : "text-orca-navy-900"}`}
          data-testid="hrdocs-upload-message"
          role="status"
        >
          {message.text}
        </p>
      )}
    </section>
  );
}

function DocumentList({
  states,
  loading,
  baseUrl,
  onRequest,
}: {
  states: (readonly [HrDocument, DocumentState])[];
  loading: boolean;
  baseUrl: string;
  onRequest: (documentId: string, idempotencyKey: string) => Promise<void>;
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading your documents…
      </p>
    );
  }
  if (states.length === 0) return <Notice>You haven&apos;t uploaded any documents yet.</Notice>;
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold text-orca-navy-900">My documents</h2>
      <ul className="space-y-3">
        {states.map(([doc, state]) => (
          <DocumentRow key={doc.documentId} doc={doc} state={state} baseUrl={baseUrl} onRequest={onRequest} />
        ))}
      </ul>
    </section>
  );
}

function DocumentRow({
  doc,
  state,
  baseUrl,
  onRequest,
}: {
  doc: HrDocument;
  state: DocumentState;
  baseUrl: string;
  onRequest: (documentId: string, idempotencyKey: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per attempt: a retry after a network error reuses it (the service returns the same
  // request); a fresh request after expiry or denial gets a new one.
  const keyRef = useRef<string | null>(null);

  async function request() {
    keyRef.current ??= crypto.randomUUID();
    setBusy(true);
    setError(null);
    try {
      await onRequest(doc.documentId, keyRef.current);
      keyRef.current = null;
    } catch (e) {
      setError(e instanceof HrDocsError ? e.message : "The request didn't go through.");
    } finally {
      setBusy(false);
    }
  }

  const requestButton = (label: string, testId: string) => (
    <button type="button" onClick={request} disabled={busy} className={buttonPrimary} data-testid={testId}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
      {label}
    </button>
  );

  return (
    <li
      className="rounded-2xl border border-border bg-surface p-4"
      data-testid="hrdocs-doc-row"
      data-document-id={doc.documentId}
      data-state={state.kind}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 break-words text-sm font-semibold text-orca-navy-900">
            <FileText className="h-4 w-4 shrink-0 text-orca-navy-700/70" aria-hidden="true" /> {doc.filename}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {`Uploaded ${formatDateTime(doc.uploadedAt)}`}
            {doc.sizeBytes ? ` · ${Math.max(1, Math.round(doc.sizeBytes / 1024))} KB` : ""}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5 text-right">
          {state.kind === "none" && (
            <>
              <p className="text-xs text-muted-foreground">To view it, ask HR for a 5-minute viewing window.</p>
              {requestButton("Request access", "hrdocs-request-access")}
            </>
          )}
          {state.kind === "pending" && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-orca-gold-050 px-3 py-1 text-xs font-medium text-orca-navy-900" data-testid="hrdocs-status">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> Awaiting HR approval
            </p>
          )}
          {state.kind === "approved" && (
            <>
              <a
                href={viewUrl(baseUrl, state.grantId)}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonPrimary}
                data-testid="hrdocs-view-link"
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" /> Open document
              </a>
              <p className="text-xs text-muted-foreground" data-testid="hrdocs-countdown" aria-live="off">
                Approved. Access ends in {formatCountdown(state.secondsLeft)}.
              </p>
            </>
          )}
          {state.kind === "expired" && (
            <>
              <p className="text-xs text-muted-foreground" data-testid="hrdocs-status">Your viewing window has ended.</p>
              {requestButton("Request again", "hrdocs-request-again")}
            </>
          )}
          {state.kind === "denied" && (
            <>
              <p className="text-xs text-muted-foreground" data-testid="hrdocs-status">HR declined the last request.</p>
              {requestButton("Request again", "hrdocs-request-again")}
            </>
          )}
          {error && <p className="text-xs text-orca-navy-900">{error}</p>}
        </div>
      </div>
    </li>
  );
}

function Notice({ children, tone = "info" }: { children: React.ReactNode; tone?: "info" | "warn" }) {
  return (
    <p
      className={`rounded-2xl border p-4 text-sm ${tone === "warn" ? "border-orca-gold-500/40 bg-orca-gold-050 text-orca-navy-900" : "border-border bg-surface text-muted-foreground"}`}
    >
      {children}
    </p>
  );
}

const buttonPrimary =
  "inline-flex items-center gap-1.5 rounded-xl bg-orca-navy-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-orca-navy-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500 disabled:opacity-60";
const buttonQuiet =
  "inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-medium text-orca-navy-900 transition hover:border-orca-navy-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orca-gold-500 disabled:opacity-60";
