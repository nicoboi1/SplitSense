import { Link } from "react-router-dom";
import { Users, FileText } from "lucide-react";
import type { RoomSummary } from "../lib/types";
import { formatGen, timeLeft } from "../lib/format";
import { StatusBadge } from "./ui";

export function RoomCard({ room }: { room: RoomSummary }) {
  const deadline =
    room.status === "evidence_open" && room.evidence_deadline
      ? timeLeft(room.evidence_deadline)
      : null;
  return (
    <Link
      to={`/rooms/${room.id}`}
      className="panel group flex flex-col gap-3 p-5 transition-colors hover:border-hairline-strong cursor-pointer"
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-[17px] font-medium leading-snug text-ink group-hover:text-lime transition-colors">
          {room.title}
        </h3>
        <StatusBadge status={room.status} />
      </div>
      <div className="mt-auto flex items-end justify-between gap-3">
        <div className="flex items-center gap-4 text-[12.5px] text-ink-subtle">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" aria-hidden />
            {room.participant_count}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" aria-hidden />
            {room.evidence_count}/{room.participant_count} packs
          </span>
          {deadline && (
            <span className={deadline.urgent ? "text-amber" : ""}>
              {deadline.label}
            </span>
          )}
        </div>
        <p className="tnum font-display text-[15px] font-semibold text-gold">
          {formatGen(room.escrow_wei)} <span className="text-[11px]">GEN</span>
        </p>
      </div>
    </Link>
  );
}
