export type RoomStatus =
  | "draft"
  | "evidence_open"
  | "ready"
  | "adjudicated"
  | "distributed"
  | "cancelled";

export interface Participant {
  address: string;
  label: string;
  urls: string[];
  note: string;
  submitted_at: number;
  ready: boolean;
  bps: number;
  payout_wei: bigint;
  rationale: string;
  paid: boolean;
}

export interface Room {
  id: number;
  title: string;
  charter: string;
  initiator: string;
  escrow_wei: bigint;
  status: RoomStatus;
  created_at: number;
  funded_at: number;
  evidence_window_secs: number;
  evidence_deadline: number;
  adjudicated_at: number;
  summary: string;
  confidence: number;
  participants: Participant[];
  evidence_checked: string[];
  inaccessible: string[];
  paid_count: number;
  payable_count: number;
  band_bps: number;
  total_bps: number;
}

export interface RoomSummary {
  id: number;
  title: string;
  status: RoomStatus;
  initiator: string;
  escrow_wei: bigint;
  participant_count: number;
  evidence_count: number;
  created_at: number;
  evidence_deadline: number;
  confidence: number;
  is_initiator?: boolean;
}

export interface Stats {
  total_rooms: number;
  by_status: Record<RoomStatus, number>;
  escrow_locked_wei: bigint;
  escrow_settled_wei: bigint;
  min_escrow_wei: bigint;
  band_bps: number;
}

/** GenLayer tx lifecycle states (terminal-bad ones need a recovery action). */
export type TxStatus =
  | "PENDING"
  | "PROPOSING"
  | "COMMITTING"
  | "REVEALING"
  | "ACCEPTED"
  | "FINALIZED"
  | "UNDETERMINED"
  | "LEADER_TIMEOUT"
  | "VALIDATORS_TIMEOUT"
  | "CANCELED"
  | "UNKNOWN";

export const TERMINAL_BAD: TxStatus[] = [
  "UNDETERMINED",
  "LEADER_TIMEOUT",
  "VALIDATORS_TIMEOUT",
  "CANCELED",
];
