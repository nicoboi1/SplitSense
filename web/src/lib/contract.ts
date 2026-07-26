/** Typed SplitSense contract bindings over the genlayer-js clients. */

import { readContract, writeContract } from "./genlayer";
import type { Room, RoomSummary, Stats } from "./types";

const toNum = (v: unknown): number => Number(v ?? 0);
const toBig = (v: unknown): bigint =>
  typeof v === "bigint" ? v : BigInt(Math.trunc(Number(v ?? 0)));
const toStr = (v: unknown): string => String(v ?? "");
const toArr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function mapSummary(r: Record<string, unknown>): RoomSummary {
  return {
    id: toNum(r.id),
    title: toStr(r.title),
    status: toStr(r.status) as RoomSummary["status"],
    initiator: toStr(r.initiator),
    escrow_wei: toBig(r.escrow_wei),
    participant_count: toNum(r.participant_count),
    evidence_count: toNum(r.evidence_count),
    created_at: toNum(r.created_at),
    evidence_deadline: toNum(r.evidence_deadline),
    confidence: toNum(r.confidence),
    is_initiator: Boolean(r.is_initiator ?? false),
  };
}

export async function fetchRoom(id: number): Promise<Room> {
  const r = (await readContract("get_room", [id])) as Record<string, unknown>;
  return {
    id: toNum(r.id),
    title: toStr(r.title),
    charter: toStr(r.charter),
    initiator: toStr(r.initiator),
    escrow_wei: toBig(r.escrow_wei),
    status: toStr(r.status) as Room["status"],
    created_at: toNum(r.created_at),
    funded_at: toNum(r.funded_at),
    evidence_window_secs: toNum(r.evidence_window_secs),
    evidence_deadline: toNum(r.evidence_deadline),
    adjudicated_at: toNum(r.adjudicated_at),
    summary: toStr(r.summary),
    confidence: toNum(r.confidence),
    participants: toArr(r.participants).map((p) => {
      const pp = p as Record<string, unknown>;
      return {
        address: toStr(pp.address),
        label: toStr(pp.label),
        urls: toArr(pp.urls).map(toStr),
        note: toStr(pp.note),
        submitted_at: toNum(pp.submitted_at),
        ready: Boolean(pp.ready),
        bps: toNum(pp.bps),
        payout_wei: toBig(pp.payout_wei),
        rationale: toStr(pp.rationale),
        paid: Boolean(pp.paid),
      };
    }),
    evidence_checked: toArr(r.evidence_checked).map(toStr),
    inaccessible: toArr(r.inaccessible).map(toStr),
    paid_count: toNum(r.paid_count),
    payable_count: toNum(r.payable_count),
    band_bps: toNum(r.band_bps),
    total_bps: toNum(r.total_bps),
  };
}

export async function fetchRooms(
  offset = 0,
  limit = 12,
): Promise<{ total: number; rooms: RoomSummary[] }> {
  const r = (await readContract("list_rooms", [offset, limit])) as Record<
    string,
    unknown
  >;
  return {
    total: toNum(r.total),
    rooms: toArr(r.rooms).map((x) => mapSummary(x as Record<string, unknown>)),
  };
}

/**
 * Rooms involving an address, newest first. The contract bounds each scan, so
 * we walk backwards with `next_before_id` until it returns 0 (or a small page
 * budget is spent) to avoid an unbounded read on a very large room space.
 */
export async function fetchParticipantRooms(
  address: string,
  maxPages = 5,
): Promise<RoomSummary[]> {
  const out: RoomSummary[] = [];
  let before = 0;
  for (let page = 0; page < maxPages; page++) {
    const r = (await readContract("get_participant_rooms", [
      address,
      before,
    ])) as Record<string, unknown>;
    out.push(
      ...toArr(r.rooms).map((x) => mapSummary(x as Record<string, unknown>)),
    );
    const next = toNum(r.next_before_id);
    if (!next || out.length >= 50) break;
    before = next;
  }
  return out;
}

export async function fetchStats(): Promise<Stats> {
  const r = (await readContract("get_stats", [])) as Record<string, unknown>;
  const by = (r.by_status ?? {}) as Record<string, unknown>;
  return {
    total_rooms: toNum(r.total_rooms),
    by_status: {
      draft: toNum(by.draft),
      evidence_open: toNum(by.evidence_open),
      ready: toNum(by.ready),
      adjudicated: toNum(by.adjudicated),
      distributed: toNum(by.distributed),
      cancelled: toNum(by.cancelled),
    },
    escrow_locked_wei: toBig(r.escrow_locked_wei),
    escrow_settled_wei: toBig(r.escrow_settled_wei),
    min_escrow_wei: toBig(r.min_escrow_wei),
    band_bps: toNum(r.band_bps),
  };
}

/* ------------------------------------------------------------------ writes */

export interface WalletCtx {
  address: `0x${string}`;
  provider: unknown;
}

export const txCreateRoom = (
  w: WalletCtx,
  title: string,
  charter: string,
  participants: string[],
  labels: string[],
  windowSecs: number,
) =>
  writeContract(w.address, w.provider, "create_room", [
    title,
    charter,
    participants,
    labels,
    windowSecs,
  ]);

export const txFund = (w: WalletCtx, roomId: number, valueWei: bigint) =>
  writeContract(w.address, w.provider, "fund", [roomId], valueWei);

export const txSubmitEvidence = (
  w: WalletCtx,
  roomId: number,
  urls: string[],
  note: string,
) => writeContract(w.address, w.provider, "submit_evidence", [roomId, urls, note]);

export const txMarkReady = (w: WalletCtx, roomId: number) =>
  writeContract(w.address, w.provider, "mark_ready", [roomId]);

export const txCloseEvidence = (w: WalletCtx, roomId: number) =>
  writeContract(w.address, w.provider, "close_evidence", [roomId]);

export const txAdjudicate = (w: WalletCtx, roomId: number) =>
  writeContract(w.address, w.provider, "adjudicate", [roomId]);

export const txClaim = (w: WalletCtx, roomId: number) =>
  writeContract(w.address, w.provider, "claim", [roomId]);

export const txCancel = (w: WalletCtx, roomId: number) =>
  writeContract(w.address, w.provider, "cancel", [roomId]);
