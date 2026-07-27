import { useState } from "react";
import { Link } from "react-router-dom";
import { useRooms } from "../hooks/useContractData";
import { RoomCard } from "../components/RoomCard";
import { EmptyState, ErrorState, Skeleton } from "../components/ui";
import { CONTRACT_ADDRESS, NETWORK_LABEL } from "../config";
import type { RoomStatus } from "../lib/types";

const PAGE = 12;

/** Turn an RPC failure into something a person can act on. */
export function readErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? "");
  if (/contract not found/i.test(raw)) {
    return `The contract is deployed but its state is not being served yet — ${NETWORK_LABEL} is still settling it. This resolves on its own; retry in a moment.`;
  }
  if (/fetch|network|Failed to fetch/i.test(raw)) {
    return `Could not reach the ${NETWORK_LABEL} RPC. Check your connection and retry.`;
  }
  return `Could not read from the SplitSense contract on ${NETWORK_LABEL}.`;
}

const FILTERS: { key: "all" | RoomStatus; label: string }[] = [
  { key: "all", label: "Active" },
  { key: "evidence_open", label: "Evidence open" },
  { key: "ready", label: "Ready for jury" },
  { key: "adjudicated", label: "Adjudicated" },
  { key: "distributed", label: "Distributed" },
  { key: "cancelled", label: "Cancelled" },
];

export function Explore() {
  const [offset, setOffset] = useState(0);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const { data, isPending, isError, error, refetch } = useRooms(offset, PAGE);

  if (!CONTRACT_ADDRESS) {
    return (
      <EmptyState
        title="Contract not deployed yet"
        hint={`The SplitSense contract address is not configured. Deploy to ${NETWORK_LABEL} and set VITE_CONTRACT_ADDRESS.`}
      />
    );
  }

  // "Active" hides cancelled rooms — they are terminal and carry no escrow —
  // but they stay one click away rather than being erased from the record.
  const rooms =
    data?.rooms.filter((r) =>
      filter === "all" ? r.status !== "cancelled" : r.status === filter,
    ) ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">
            Split rooms
          </h1>
          <p className="mt-1 text-sm text-ink-subtle">
            {data
              ? `${rooms.length} shown · ${data.total} opened on ${NETWORK_LABEL}`
              : " "}
          </p>
        </div>
        <div
          className="flex flex-wrap gap-1.5"
          role="group"
          aria-label="Filter rooms by status"
        >
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              className={`cursor-pointer rounded-full border px-3 py-1 text-[13px] transition-colors ${
                filter === f.key
                  ? "border-lime/60 bg-lime/10 text-lime"
                  : "border-hairline text-ink-subtle hover:text-ink"
              }`}
              aria-pressed={filter === f.key}
            >
              {f.label}
            </button>
          ))}
        </div>
      </header>

      {isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[130px]" />
          ))}
        </div>
      ) : isError || !data ? (
        // Never fall through to the empty state on a failed read: "no rooms"
        // and "we could not reach the chain" mean very different things.
        <ErrorState
          message={readErrorMessage(error)}
          onRetry={() => refetch()}
        />
      ) : rooms.length === 0 ? (
        <EmptyState
          title={filter === "all" ? "No active rooms" : "No rooms in this state"}
          hint="Open the first split room and lock a prize for your team."
          action={
            <Link to="/create" className="btn-primary">
              Create split room
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {rooms.map((r) => (
            <RoomCard key={r.id} room={r} />
          ))}
        </div>
      )}

      {data && data.total > PAGE && (
        <nav
          className="flex items-center justify-center gap-3 pt-2"
          aria-label="Pagination"
        >
          <button
            type="button"
            className="btn-secondary"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
          >
            Newer
          </button>
          <span className="text-[13px] text-ink-subtle">
            {offset + 1}–{Math.min(offset + PAGE, data.total)} of {data.total}
          </span>
          <button
            type="button"
            className="btn-secondary"
            disabled={offset + PAGE >= data.total}
            onClick={() => setOffset(offset + PAGE)}
          >
            Older
          </button>
        </nav>
      )}
    </div>
  );
}
