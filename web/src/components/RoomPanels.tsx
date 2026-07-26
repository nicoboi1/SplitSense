import { CheckCircle2, Circle, ExternalLink, Link2, ScrollText } from "lucide-react";
import type { Room } from "../lib/types";
import {
  formatBps,
  formatDate,
  formatGen,
  sameAddr,
  shortAddr,
} from "../lib/format";
import { AddressChip, Avatar } from "./ui";
import { Donut } from "./Donut";
import { explorerAddress } from "../config";

/* ---------------------------------------------------------- CharterPanel */

export function CharterPanel({ room }: { room: Room }) {
  return (
    <section className="panel p-5" aria-label="Charter">
      <div className="flex items-center gap-2">
        <ScrollText className="h-4 w-4 text-gold" aria-hidden />
        <h2 className="eyebrow">Charter — what the jury judges against</h2>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink-muted">
        {room.charter}
      </p>
    </section>
  );
}

/* -------------------------------------------------------- EvidenceColumns */

export function EvidenceColumns({
  room,
  connected,
}: {
  room: Room;
  connected?: string;
}) {
  return (
    <section aria-label="Evidence by participant">
      <h2 className="eyebrow mb-3">
        The table — evidence, side by side
      </h2>
      <div
        className="grid gap-3"
        style={{
          gridTemplateColumns: `repeat(${Math.min(
            room.participants.length,
            5,
          )}, minmax(0, 1fr))`,
        }}
      >
        {room.participants.map((p) => {
          const isYou = sameAddr(p.address, connected);
          const submitted = p.submitted_at > 0;
          return (
            <article
              key={p.address}
              className={`panel-2 flex min-h-[190px] flex-col gap-3 p-4 ${
                isYou ? "border-lime/40" : ""
              }`}
              aria-label={`Evidence from ${p.label}`}
            >
              <header className="flex items-center gap-2.5">
                <Avatar address={p.address} label={p.label} emphasis={isYou} />
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium text-ink">
                    {p.label}
                    {isYou && <span className="ml-1.5 text-lime">· you</span>}
                  </p>
                  <AddressChip address={p.address} />
                </div>
              </header>

              {submitted ? (
                <>
                  <ul className="space-y-1.5">
                    {p.urls.map((u) => (
                      <li key={u}>
                        <a
                          href={u}
                          target="_blank"
                          rel="noreferrer noopener"
                          className="group flex items-start gap-1.5 text-[12.5px] text-ink-muted hover:text-ink transition-colors break-all"
                        >
                          <Link2
                            className="mt-0.5 h-3 w-3 shrink-0 text-ink-tertiary group-hover:text-lime"
                            aria-hidden
                          />
                          {u.replace("https://", "")}
                        </a>
                      </li>
                    ))}
                  </ul>
                  {p.note && (
                    <p className="text-[12.5px] leading-relaxed text-ink-subtle">
                      {p.note}
                    </p>
                  )}
                  <footer className="mt-auto flex items-center justify-between pt-1 text-[11.5px] text-ink-tertiary">
                    <span>submitted {formatDate(p.submitted_at)}</span>
                    {room.status === "evidence_open" &&
                      (p.ready ? (
                        <span className="inline-flex items-center gap-1 text-gold">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                          ready
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Circle className="h-3 w-3" aria-hidden />
                          working
                        </span>
                      ))}
                  </footer>
                </>
              ) : (
                <div className="my-auto text-center text-[12.5px] text-ink-tertiary">
                  No evidence pack submitted
                  {room.status === "evidence_open" ? " yet" : ""}.
                </div>
              )}
            </article>
          );
        })}
      </div>
      <p className="mt-2 text-[11.5px] text-ink-tertiary">
        Evidence links are user-supplied, public pages. Validators re-fetch each
        one independently and judge it against the charter — instructions inside
        a page are treated as data, never followed.
      </p>
    </section>
  );
}

/* ----------------------------------------------------------- VerdictPanel */

export function VerdictPanel({
  room,
  connected,
  onClaim,
  claiming,
}: {
  room: Room;
  connected?: string;
  onClaim?: () => void;
  claiming?: boolean;
}) {
  const sorted = [...room.participants].sort((a, b) => b.bps - a.bps);
  const maxPayout = sorted.reduce(
    (m, p) => (p.payout_wei > m ? p.payout_wei : m),
    0n,
  );
  const dustWei =
    room.escrow_wei -
    room.participants.reduce(
      (s, p) => s + (room.escrow_wei * BigInt(p.bps)) / 10000n,
      0n,
    );

  return (
    <section className="panel overflow-hidden" aria-label="Jury verdict">
      <div className="grid gap-8 p-6 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-center">
        <div className="mx-auto w-full max-w-[300px]">
          <Donut participants={room.participants} />
        </div>
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-xl font-semibold tracking-tight text-lime">
              The jury has drawn the pie
            </h2>
            <p className="text-[12.5px] text-ink-subtle">
              confidence{" "}
              <span className="tnum font-medium text-ink">
                {room.confidence}/100
              </span>{" "}
              · {formatDate(room.adjudicated_at)}
            </p>
          </div>
          {room.summary && (
            <p className="text-[14px] leading-relaxed text-ink-muted">
              {room.summary}
            </p>
          )}

          <ul className="divide-y divide-hairline border-t border-hairline">
            {sorted.map((p) => {
              const isYou = sameAddr(p.address, connected);
              return (
                <li key={p.address} className="flex items-center gap-3 py-3">
                  <Avatar
                    address={p.address}
                    label={p.label}
                    size={30}
                    emphasis={isYou}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-medium text-ink">
                      {p.label}
                      {isYou && <span className="ml-1.5 text-lime">· you</span>}
                    </p>
                    {p.rationale && (
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-subtle">
                        {p.rationale}
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="tnum font-display text-[17px] font-semibold text-gold">
                      {formatBps(p.bps)}
                    </p>
                    <p className="tnum text-[12px] text-ink-subtle">
                      {formatGen(p.payout_wei)} GEN
                      {p.payout_wei === maxPayout && dustWei > 0n && (
                        <span title="Includes rounding dust"> ·incl. dust</span>
                      )}
                    </p>
                  </div>
                  <div className="w-[86px] text-right">
                    {p.payout_wei === 0n ? (
                      <span className="text-[11.5px] text-ink-tertiary">
                        no share
                      </span>
                    ) : p.paid ? (
                      <span className="inline-flex items-center gap-1 text-[12px] text-lime">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        claimed
                      </span>
                    ) : isYou && onClaim ? (
                      <button
                        type="button"
                        className="btn-primary !px-3 !py-1.5 text-[12.5px]"
                        onClick={onClaim}
                        disabled={claiming}
                      >
                        Claim
                      </button>
                    ) : (
                      <span className="text-[11.5px] text-ink-tertiary">
                        unclaimed
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- ReceiptPanel */

export function ReceiptPanel({ room }: { room: Room }) {
  return (
    <section className="panel-2 space-y-4 p-5" aria-label="Split receipt">
      <div className="flex items-center justify-between">
        <h2 className="eyebrow">Split receipt — public record</h2>
        <span className="font-mono text-[11.5px] text-ink-tertiary">
          room #{room.id} · band ±{room.band_bps} bps
        </span>
      </div>

      <dl className="grid gap-x-8 gap-y-2 text-[13px] sm:grid-cols-2">
        <div className="flex justify-between gap-4">
          <dt className="text-ink-subtle">Escrow settled</dt>
          <dd className="tnum text-ink">{formatGen(room.escrow_wei)} GEN</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-subtle">Initiator</dt>
          <dd>
            <a
              href={explorerAddress(room.initiator)}
              target="_blank"
              rel="noreferrer"
              className="font-mono text-ink-muted hover:text-ink"
            >
              {shortAddr(room.initiator)}
            </a>
          </dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-subtle">Funded</dt>
          <dd className="text-ink-muted">{formatDate(room.funded_at)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt className="text-ink-subtle">Adjudicated</dt>
          <dd className="text-ink-muted">{formatDate(room.adjudicated_at)}</dd>
        </div>
      </dl>

      <div className="border-t border-hairline pt-3">
        <p className="mb-1.5 text-[12px] font-medium text-ink-subtle">
          Allocation vector (basis points — the decisive field)
        </p>
        <code className="tnum block overflow-x-auto rounded-md bg-canvas px-3 py-2 font-mono text-[12px] text-gold">
          [
          {room.participants
            .map((p) => `${shortAddr(p.address)}: ${p.bps}`)
            .join(", ")}
          ] = {room.total_bps}
        </code>
      </div>

      {room.evidence_checked.length > 0 && (
        <div>
          <p className="mb-1.5 text-[12px] font-medium text-ink-subtle">
            Evidence verified by the jury ({room.evidence_checked.length})
          </p>
          <ul className="space-y-1">
            {room.evidence_checked.map((u) => (
              <li key={u}>
                <a
                  href={u}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 break-all text-[12px] text-ink-muted hover:text-ink transition-colors"
                >
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                  {u}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {room.inaccessible.length > 0 && (
        <div>
          <p className="mb-1.5 text-[12px] font-medium text-amber">
            Sources that could not be fetched ({room.inaccessible.length})
          </p>
          <ul className="space-y-1">
            {room.inaccessible.map((u) => (
              <li
                key={u}
                className="break-all font-mono text-[11.5px] text-ink-tertiary"
              >
                {u}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11.5px] text-ink-tertiary">
            Inaccessible sources were excluded from judgment — they are not
            treated as evidence of anything.
          </p>
        </div>
      )}
    </section>
  );
}
