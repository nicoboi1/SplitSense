import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Inbox,
  Loader2,
  RefreshCw,
  X,
} from "lucide-react";
import { NETWORK_LABEL, explorerAddress, explorerTx } from "../config";
import { addressHue, initials, shortAddr } from "../lib/format";
import type { RoomStatus, TxStatus } from "../lib/types";
import type { TxPhase } from "../hooks/useTx";

/* ------------------------------------------------------------ StatusBadge */

const STATUS_META: Record<
  RoomStatus,
  { label: string; cls: string; dot: string }
> = {
  draft: {
    label: "Awaiting escrow",
    cls: "text-ink-subtle border-hairline-strong",
    dot: "bg-[color:var(--ink-tertiary)]",
  },
  evidence_open: {
    label: "Evidence open",
    cls: "text-ink-muted border-hairline-strong",
    dot: "bg-[color:var(--ok)]",
  },
  ready: {
    label: "Ready for jury",
    cls: "text-gold border-[color:var(--gold-soft)]",
    dot: "bg-[color:var(--gold)]",
  },
  adjudicated: {
    label: "Adjudicated",
    cls: "text-lime border-[color:var(--lime)]/50",
    dot: "bg-[color:var(--lime)]",
  },
  distributed: {
    label: "Distributed",
    cls: "text-lime border-[color:var(--lime)]/50",
    dot: "bg-[color:var(--lime)]",
  },
  cancelled: {
    label: "Cancelled",
    cls: "text-ink-tertiary border-hairline",
    dot: "bg-[color:var(--ink-tertiary)]",
  },
};

export function StatusBadge({ status }: { status: RoomStatus }) {
  const m = STATUS_META[status] ?? STATUS_META.draft;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${m.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} aria-hidden />
      {m.label}
    </span>
  );
}

/* ------------------------------------------------------------ AddressChip */

export function AddressChip({
  address,
  className = "",
}: {
  address: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard?.writeText(address);
          setCopied(true);
          setTimeout(() => setCopied(false), 1200);
        }}
        className="font-mono text-[12.5px] text-ink-muted hover:text-ink transition-colors cursor-pointer inline-flex items-center gap-1"
        title="Copy address"
        aria-label={`Copy address ${address}`}
      >
        {shortAddr(address)}
        {copied ? (
          <Check className="h-3 w-3 text-lime" aria-hidden />
        ) : (
          <Copy className="h-3 w-3 opacity-60" aria-hidden />
        )}
      </button>
      <a
        href={explorerAddress(address)}
        target="_blank"
        rel="noreferrer"
        className="text-ink-tertiary hover:text-ink transition-colors"
        title="View on explorer"
        aria-label="View address on explorer"
      >
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </span>
  );
}

/* ----------------------------------------------------------------- Avatar */

export function Avatar({
  address,
  label,
  size = 34,
  emphasis = false,
}: {
  address: string;
  label: string;
  size?: number;
  emphasis?: boolean;
}) {
  const hue = addressHue(address);
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-display font-semibold select-none shrink-0"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.38,
        color: `hsl(${hue} 45% 78%)`,
        background: `hsl(${hue} 32% 17%)`,
        border: `1.5px solid hsl(${hue} 45% ${emphasis ? 62 : 34}%)`,
      }}
      title={label}
      aria-hidden
    >
      {initials(label)}
    </span>
  );
}

/* ------------------------------------------------------------ Async states */

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function EmptyState({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      <Inbox className="h-7 w-7 text-ink-tertiary" aria-hidden />
      <p className="font-display text-lg text-ink-muted">{title}</p>
      {hint && <p className="max-w-sm text-sm text-ink-subtle">{hint}</p>}
      {action}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <div className="panel flex flex-col items-center justify-center gap-3 px-6 py-12 text-center">
      <AlertTriangle className="h-6 w-6 text-amber" aria-hidden />
      <p className="text-sm text-ink-muted">
        {message ?? `Could not reach the ${NETWORK_LABEL} RPC.`}
      </p>
      {onRetry && (
        <button type="button" className="btn-secondary" onClick={onRetry}>
          <RefreshCw className="h-4 w-4" aria-hidden /> Retry
        </button>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ TxLifecycle */

const TX_STEPS: TxStatus[] = [
  "PENDING",
  "PROPOSING",
  "COMMITTING",
  "REVEALING",
  "ACCEPTED",
  "FINALIZED",
];

export function TxLifecycle({ status, hash }: { status: TxStatus; hash: string }) {
  const idx = TX_STEPS.indexOf(status);
  return (
    <div className="space-y-2.5">
      <ol className="flex items-center gap-1" aria-label="Transaction lifecycle">
        {TX_STEPS.map((s, i) => (
          <li key={s} className="flex items-center gap-1">
            <span
              className={`h-1.5 rounded-full transition-all duration-500 ${
                i < idx
                  ? "w-5 bg-lime/60"
                  : i === idx
                    ? "w-8 bg-lime"
                    : "w-5 bg-surface-3"
              }`}
              title={s}
            />
          </li>
        ))}
      </ol>
      <p className="flex items-center gap-2 text-[13px] text-ink-subtle">
        <Loader2 className="h-3.5 w-3.5 animate-spin text-lime" aria-hidden />
        <span className="font-mono">{status}</span>
        <span aria-hidden>·</span>
        <a
          className="inline-flex items-center gap-1 hover:text-ink transition-colors"
          href={explorerTx(hash)}
          target="_blank"
          rel="noreferrer"
        >
          view on explorer <ExternalLink className="h-3 w-3" aria-hidden />
        </a>
      </p>
      <p className="text-[12px] text-ink-tertiary">
        Reads settle at <span className="font-mono">ACCEPTED</span>; consensus
        calls can take a few minutes on the serial queue.
      </p>
    </div>
  );
}

/* ----------------------------------------------------------- TxPhase view */

export function TxPhaseView({
  phase,
  onDismiss,
  successNote,
}: {
  phase: TxPhase;
  onDismiss: () => void;
  successNote?: string;
}) {
  if (phase.kind === "idle") return null;
  return (
    <div className="panel-2 p-4" role="status" aria-live="polite">
      {phase.kind === "signing" && (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Loader2 className="h-4 w-4 animate-spin text-lime" aria-hidden />
          Confirm the transaction in your wallet…
        </p>
      )}
      {phase.kind === "tracking" && (
        <TxLifecycle status={phase.status} hash={phase.hash} />
      )}
      {phase.kind === "success" && (
        <div className="flex items-start justify-between gap-3">
          <p className="flex items-center gap-2 text-sm text-lime">
            <Check className="h-4 w-4" aria-hidden />
            {successNote ?? `Transaction settled on ${NETWORK_LABEL}.`}
            <a
              className="ml-1 inline-flex items-center gap-1 text-ink-subtle hover:text-ink transition-colors"
              href={explorerTx(phase.hash)}
              target="_blank"
              rel="noreferrer"
            >
              tx <ExternalLink className="h-3 w-3" aria-hidden />
            </a>
          </p>
          <button
            type="button"
            className="text-ink-tertiary hover:text-ink cursor-pointer"
            onClick={onDismiss}
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
      {phase.kind === "failed" && (
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm text-danger">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
              {phase.message}
            </p>
            {phase.hash && (
              <a
                className="inline-flex items-center gap-1 text-[12px] text-ink-subtle hover:text-ink transition-colors"
                href={explorerTx(phase.hash)}
                target="_blank"
                rel="noreferrer"
              >
                inspect transaction <ExternalLink className="h-3 w-3" aria-hidden />
              </a>
            )}
          </div>
          <button
            type="button"
            className="text-ink-tertiary hover:text-ink cursor-pointer"
            onClick={onDismiss}
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- ConfirmModal */

export function ConfirmModal({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
  danger = false,
  busy = false,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  danger?: boolean;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    ref.current?.querySelector("button")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="panel w-full max-w-md p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display text-lg font-semibold">{title}</h3>
        <div className="mt-3 space-y-2 text-sm text-ink-muted">{children}</div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? "btn-danger" : "btn-primary"}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
