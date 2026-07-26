import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useAccount } from "wagmi";
import {
  Ban,
  Clock,
  Gavel,
  Landmark,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useRoom } from "../hooks/useContractData";
import { useTx } from "../hooks/useTx";
import {
  txAdjudicate,
  txCancel,
  txClaim,
  txCloseEvidence,
  txFund,
  txMarkReady,
  txSubmitEvidence,
} from "../lib/contract";
import type { Room } from "../lib/types";
import {
  formatGen,
  sameAddr,
  timeLeft,
  windowLabel,
} from "../lib/format";
import {
  AddressChip,
  Avatar,
  ConfirmModal,
  ErrorState,
  Skeleton,
  StatusBadge,
  TxPhaseView,
} from "../components/ui";
import {
  CharterPanel,
  EvidenceColumns,
  ReceiptPanel,
  VerdictPanel,
} from "../components/RoomPanels";
import { MAX_URLS, MIN_ESCROW_GEN } from "../config";
import { readErrorMessage } from "./Explore";

export function RoomDetail() {
  const { id } = useParams();
  const roomId = Number(id);
  const { address } = useAccount();
  const { data: room, isPending, isError, error, refetch } = useRoom(roomId);
  const { phase, send, reset } = useTx();

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-40" />
        <Skeleton className="h-64" />
      </div>
    );
  }
  if (isError || !room) {
    return (
      <ErrorState message={readErrorMessage(error)} onRetry={() => refetch()} />
    );
  }

  return (
    <RoomView
      room={room}
      connected={address}
      phase={phase}
      send={send}
      reset={reset}
    />
  );
}

function RoomView({
  room,
  connected,
  phase,
  send,
  reset,
}: {
  room: Room;
  connected?: `0x${string}`;
  phase: ReturnType<typeof useTx>["phase"];
  send: ReturnType<typeof useTx>["send"];
  reset: () => void;
}) {
  const isInitiator = sameAddr(room.initiator, connected);
  const me = room.participants.find((p) => sameAddr(p.address, connected));
  const busy = phase.kind === "signing" || phase.kind === "tracking";
  const deadline = timeLeft(room.evidence_deadline);
  const evidenceCount = room.participants.filter(
    (p) => p.submitted_at > 0,
  ).length;

  const showVerdict =
    room.status === "adjudicated" || room.status === "distributed";

  return (
    <div className="space-y-6">
      {/* -------------------------------------------------- header */}
      <header className="panel space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <StatusBadge status={room.status} />
            <h1 className="font-display text-[26px] font-semibold leading-tight tracking-tight sm:text-3xl">
              {room.title}
            </h1>
            <p className="text-[12.5px] text-ink-subtle">
              opened by <AddressChip address={room.initiator} />
            </p>
          </div>
          <div className="text-right">
            <p className="tnum font-display text-2xl font-semibold text-gold">
              {formatGen(room.escrow_wei)}{" "}
              <span className="text-sm font-medium">GEN</span>
            </p>
            <p className="text-[12px] text-ink-subtle">
              {room.status === "draft" ? "escrow to be locked" : "in escrow"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4">
          {/* the table: avatars in fixed order */}
          <div className="flex items-center">
            {room.participants.map((p, i) => (
              <span key={p.address} style={{ marginLeft: i ? -8 : 0 }}>
                <Avatar
                  address={p.address}
                  label={p.label}
                  size={36}
                  emphasis={sameAddr(p.address, connected)}
                />
              </span>
            ))}
            <span className="ml-3 text-[12.5px] text-ink-subtle">
              {room.participants.length} at the table · fixed at creation
            </span>
          </div>
          {room.status === "evidence_open" && (
            <p
              className={`inline-flex items-center gap-1.5 text-[13px] ${
                deadline.urgent ? "text-amber" : "text-ink-subtle"
              }`}
            >
              <Clock className="h-3.5 w-3.5" aria-hidden />
              {deadline.over
                ? "evidence window closed — anyone can run the split"
                : `${deadline.label} · ${evidenceCount}/${room.participants.length} packs in`}
            </p>
          )}
        </div>
      </header>

      <TxPhaseView phase={phase} onDismiss={reset} />

      {/* -------------------------------------------------- verdict first */}
      {showVerdict && (
        <VerdictPanel
          room={room}
          connected={connected}
          claiming={busy}
          onClaim={
            me && !me.paid && me.payout_wei > 0n
              ? () => send((w) => txClaim(w, room.id))
              : undefined
          }
        />
      )}

      {/* -------------------------------------------------- actions */}
      <ActionBar
        room={room}
        isInitiator={isInitiator}
        isParticipant={Boolean(me)}
        meReady={me?.ready ?? false}
        meSubmitted={(me?.submitted_at ?? 0) > 0}
        busy={busy}
        send={send}
      />

      {/* -------------------------------------------------- body */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <EvidenceColumns room={room} connected={connected} />
          {showVerdict && <ReceiptPanel room={room} />}
        </div>
        <div className="space-y-6">
          <CharterPanel room={room} />
          {room.status === "cancelled" && (
            <div className="panel-2 p-5 text-sm text-ink-subtle">
              This room was cancelled before any evidence was judged.
              {room.escrow_wei > 0n &&
                " The escrow was refunded to the initiator."}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- ActionBar */

function ActionBar({
  room,
  isInitiator,
  isParticipant,
  meReady,
  meSubmitted,
  busy,
  send,
}: {
  room: Room;
  isInitiator: boolean;
  isParticipant: boolean;
  meReady: boolean;
  meSubmitted: boolean;
  busy: boolean;
  send: ReturnType<typeof useTx>["send"];
}) {
  const [modal, setModal] = useState<
    "fund" | "adjudicate" | "cancel" | "evidence" | null
  >(null);
  const [fundAmount, setFundAmount] = useState("0.05");
  const [urls, setUrls] = useState<string[]>([""]);
  const [note, setNote] = useState("");
  const deadline = timeLeft(room.evidence_deadline);

  const validUrls = useMemo(
    () =>
      urls
        .map((u) => u.trim())
        .filter((u) => u.length > 0),
    [urls],
  );
  const urlsOk =
    validUrls.length >= 1 &&
    validUrls.length <= MAX_URLS &&
    validUrls.every((u) => u.startsWith("https://") && u.length <= 300);

  const close = () => setModal(null);

  /* ---- draft ---- */
  if (room.status === "draft") {
    return (
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
        <p className="text-sm text-ink-muted">
          {isInitiator
            ? "Lock the prize to open the evidence window."
            : "Waiting for the initiator to lock the escrow."}
          <span className="ml-2 text-ink-subtle">
            window: {windowLabel(room.evidence_window_secs)}
          </span>
        </p>
        {isInitiator && (
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-danger"
              onClick={() => setModal("cancel")}
              disabled={busy}
            >
              <Ban className="h-4 w-4" aria-hidden /> Cancel room
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => setModal("fund")}
              disabled={busy}
            >
              <Landmark className="h-4 w-4" aria-hidden /> Fund escrow
            </button>
          </div>
        )}
        <ConfirmModal
          open={modal === "fund"}
          title="Lock escrow"
          confirmLabel={`Lock ${fundAmount || "0"} GEN`}
          onConfirm={() => {
            const wei = BigInt(
              Math.round(parseFloat(fundAmount || "0") * 1e6),
            ) * BigInt(1e12);
            close();
            send((w) => txFund(w, room.id, wei));
          }}
          onClose={close}
          busy={busy}
        >
          <p>
            The amount is held by the contract and can only leave through the
            jury's allocation vector (or a full refund if you cancel before any
            evidence lands).
          </p>
          <label className="label mt-3" htmlFor="fund-amount">
            Amount in GEN (min {MIN_ESCROW_GEN})
          </label>
          <input
            id="fund-amount"
            className="input tnum"
            type="number"
            min={MIN_ESCROW_GEN}
            step="0.01"
            value={fundAmount}
            onChange={(e) => setFundAmount(e.target.value)}
          />
        </ConfirmModal>
        <CancelModal
          open={modal === "cancel"}
          room={room}
          onClose={close}
          busy={busy}
          send={send}
        />
      </div>
    );
  }

  /* ---- evidence_open ---- */
  if (room.status === "evidence_open") {
    const canCancel =
      isInitiator &&
      room.participants.every((p) => p.submitted_at === 0);
    return (
      <div className="panel space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-ink-muted">
            {isParticipant
              ? meSubmitted
                ? meReady
                  ? "You are marked ready. The split runs when everyone is ready or the window closes."
                  : "Your pack is in — mark yourself ready when it's final."
                : "Submit your evidence pack: public links to the work itself."
              : deadline.over
                ? "The window is closed. Anyone can run the fair split."
                : "Participants are assembling their evidence."}
          </p>
          <div className="flex flex-wrap gap-2">
            {canCancel && (
              <button
                type="button"
                className="btn-danger"
                onClick={() => setModal("cancel")}
                disabled={busy}
              >
                <Ban className="h-4 w-4" aria-hidden /> Cancel &amp; refund
              </button>
            )}
            {isInitiator && !deadline.over && (
              <button
                type="button"
                className="btn-secondary"
                onClick={() => send((w) => txCloseEvidence(w, room.id))}
                disabled={
                  busy || room.participants.some((p) => p.submitted_at === 0)
                }
                title={
                  room.participants.some((p) => p.submitted_at === 0)
                    ? "Every participant must submit before evidence can be closed early — nobody may be shut out of their own room"
                    : "Freeze evidence early and hand the room to the jury"
                }
              >
                Close evidence
              </button>
            )}
            {deadline.over ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => setModal("adjudicate")}
                disabled={busy}
              >
                <Gavel className="h-4 w-4" aria-hidden /> Run fair split
              </button>
            ) : (
              isParticipant && (
                <>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setModal("evidence")}
                    disabled={busy}
                  >
                    <Upload className="h-4 w-4" aria-hidden />
                    {meSubmitted ? "Replace evidence" : "Submit evidence"}
                  </button>
                  {meSubmitted && !meReady && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => send((w) => txMarkReady(w, room.id))}
                      disabled={busy}
                    >
                      Mark ready
                    </button>
                  )}
                </>
              )
            )}
          </div>
        </div>

        {/* evidence modal */}
        <ConfirmModal
          open={modal === "evidence"}
          title={meSubmitted ? "Replace your evidence pack" : "Submit evidence"}
          confirmLabel="Submit pack"
          onConfirm={() => {
            close();
            send((w) => txSubmitEvidence(w, room.id, validUrls, note.trim()));
          }}
          onClose={close}
          busy={busy}
        >
          <p className="text-[13px]">
            Public <span className="font-mono">https://</span> links only —
            repos, PRs, designs, docs, dashboards. Evidence is about the{" "}
            <em>work</em>, not the people.
            {meSubmitted &&
              " Replacing your pack resets your ready flag."}
          </p>
          <div className="mt-3 space-y-2">
            {urls.map((u, i) => (
              <div key={i} className="flex gap-2">
                <label className="sr-only" htmlFor={`url-${i}`}>
                  Evidence URL {i + 1}
                </label>
                <input
                  id={`url-${i}`}
                  className="input font-mono !text-[13px]"
                  placeholder="https://github.com/…"
                  value={u}
                  onChange={(e) =>
                    setUrls(urls.map((x, j) => (j === i ? e.target.value : x)))
                  }
                />
                {urls.length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost !px-2"
                    onClick={() => setUrls(urls.filter((_, j) => j !== i))}
                    aria-label={`Remove URL ${i + 1}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            {urls.length < MAX_URLS && (
              <button
                type="button"
                className="btn-ghost !px-2 text-[13px]"
                onClick={() => setUrls([...urls, ""])}
              >
                <Plus className="h-4 w-4" aria-hidden /> Add link
              </button>
            )}
          </div>
          <label className="label mt-3" htmlFor="evidence-note">
            Note about the work (optional, max 1200 chars)
          </label>
          <textarea
            id="evidence-note"
            className="input min-h-[90px]"
            maxLength={1200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What you built, where to look, how to verify it."
          />
          {!urlsOk && validUrls.length > 0 && (
            <p className="mt-2 text-[12.5px] text-amber">
              Every link must start with https:// (max 300 chars, up to{" "}
              {MAX_URLS}).
            </p>
          )}
        </ConfirmModal>

        <AdjudicateModal
          open={modal === "adjudicate"}
          room={room}
          onClose={close}
          busy={busy}
          send={send}
        />
        <CancelModal
          open={modal === "cancel"}
          room={room}
          onClose={close}
          busy={busy}
          send={send}
        />
      </div>
    );
  }

  /* ---- ready ---- */
  if (room.status === "ready") {
    return (
      <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
        <p className="text-sm text-ink-muted">
          Evidence is frozen. Anyone may summon the jury — validators fetch
          every source and must agree on the split.
        </p>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setModal("adjudicate")}
          disabled={busy}
        >
          <Gavel className="h-4 w-4" aria-hidden /> Run fair split
        </button>
        <AdjudicateModal
          open={modal === "adjudicate"}
          room={room}
          onClose={close}
          busy={busy}
          send={send}
        />
      </div>
    );
  }

  return null;
}

function AdjudicateModal({
  open,
  room,
  onClose,
  busy,
  send,
}: {
  open: boolean;
  room: Room;
  onClose: () => void;
  busy: boolean;
  send: ReturnType<typeof useTx>["send"];
}) {
  return (
    <ConfirmModal
      open={open}
      title="Run the fair split"
      confirmLabel="Summon the jury"
      onConfirm={() => {
        onClose();
        send((w) => txAdjudicate(w, room.id), { timeoutMs: 8 * 60_000 });
      }}
      onClose={onClose}
      busy={busy}
    >
      <p>
        GenLayer validators will each fetch every evidence link, judge it
        against the charter, and must agree on an allocation vector summing to
        10000 bps. <strong>{formatGen(room.escrow_wei)} GEN</strong> will become
        claimable exactly by that vector.
      </p>
      <p className="text-[12.5px] text-ink-tertiary">
        This runs on a serial consensus queue and can take a few minutes. If
        validators can't agree, nothing changes and the room stays ready for a
        retry.
      </p>
    </ConfirmModal>
  );
}

function CancelModal({
  open,
  room,
  onClose,
  busy,
  send,
}: {
  open: boolean;
  room: Room;
  onClose: () => void;
  busy: boolean;
  send: ReturnType<typeof useTx>["send"];
}) {
  return (
    <ConfirmModal
      open={open}
      title="Cancel this room"
      confirmLabel={
        room.escrow_wei > 0n
          ? `Cancel & refund ${formatGen(room.escrow_wei)} GEN`
          : "Cancel room"
      }
      onConfirm={() => {
        onClose();
        send((w) => txCancel(w, room.id));
      }}
      onClose={onClose}
      danger
      busy={busy}
    >
      <p>
        Cancelling is only possible before any evidence pack lands.
        {room.escrow_wei > 0n &&
          " The full escrow returns to your wallet on finality."}{" "}
        This cannot be undone.
      </p>
    </ConfirmModal>
  );
}
