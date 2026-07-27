import { Link } from "react-router-dom";
import { ArrowRight, FileSearch, Scale, Coins } from "lucide-react";
import { useStats } from "../hooks/useContractData";
import { useReveal } from "../hooks/useReveal";
import { formatGen } from "../lib/format";
import { CONTRACT_ADDRESS } from "../config";
import { Skeleton } from "../components/ui";
import { SceneBackground } from "../components/SceneBackground";

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="panel-2 px-5 py-4">
      <p className="tnum font-display text-2xl font-semibold text-ink">
        {value}
      </p>
      <p className="mt-0.5 text-[12px] uppercase tracking-[0.12em] text-ink-subtle">
        {label}
      </p>
    </div>
  );
}

export function Landing() {
  const stats = useStats();
  useReveal();

  return (
    <div className="space-y-20">
      {/* Hero — asymmetric: copy left, verdict fragment right.
          The 3D allocation ring sits behind it, bleeding past the shell
          gutters so it reads as depth rather than as a boxed widget. */}
      <section className="relative grid items-center gap-10 overflow-hidden pt-6 lg:grid-cols-[7fr_5fr]">
        <div
          className="pointer-events-none absolute -inset-x-[12vw] -top-32 bottom-[-18%] z-0 hidden overflow-hidden lg:block"
          aria-hidden
        >
          <SceneBackground className="h-full w-full" />
          <div className="hero-veil absolute inset-0" />
        </div>

        <div className="relative z-10 space-y-6" data-reveal>
          <p className="eyebrow">The contribution court</p>
          <h1 className="font-display text-4xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-5xl">
            Ship together.
            <br />
            Split it <span className="text-lime">on evidence</span>,
            <br />
            not on volume.
          </h1>
          <p className="max-w-xl text-[16px] leading-relaxed text-ink-muted">
            Lock a shared prize in escrow, agree on a charter, and let a
            multi-model validator jury read everyone's real work — repos,
            designs, docs — before it draws the pie. The percentages settle
            on-chain; nobody has to win an argument.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/create" className="btn-primary">
              Create split room <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link to="/rooms" className="btn-secondary">
              Explore rooms
            </Link>
          </div>
        </div>

        {/* Stylized allocation fragment */}
        <div
          className="panel lift relative z-10 overflow-hidden p-6"
          aria-hidden
          data-reveal
          data-delay="1"
        >
          <p className="eyebrow">Latest verdict shape</p>
          <svg viewBox="0 0 320 150" className="mt-4 w-full">
            {[
              { w: 96, label: "45.00%" },
              { w: 74, label: "35.00%" },
              { w: 42, label: "20.00%" },
            ].map((b, i) => (
              <g key={i} transform={`translate(0 ${i * 48})`}>
                <rect
                  x="0"
                  y="8"
                  width={b.w * 2.1}
                  height="26"
                  rx="6"
                  fill="var(--gold)"
                  opacity={0.85 - i * 0.18}
                />
                <text
                  x={b.w * 2.1 + 12}
                  y="26"
                  className="tnum"
                  style={{
                    fill: "var(--ink-muted)",
                    font: "600 15px 'Space Grotesk Variable'",
                  }}
                >
                  {b.label}
                </text>
              </g>
            ))}
          </svg>
          <p className="mt-3 text-[12px] text-ink-tertiary">
            Basis points, summing to exactly 10000 — the only thing that moves
            the money.
          </p>
        </div>
      </section>

      {/* Live stats */}
      <section aria-label="Live contract statistics" data-reveal>
        {!CONTRACT_ADDRESS || stats.isError ? null : stats.isPending ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[84px]" />
            ))}
          </div>
        ) : stats.data ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile
              label="Split rooms"
              value={String(stats.data.total_rooms)}
            />
            <StatTile
              label="GEN in escrow"
              value={formatGen(stats.data.escrow_locked_wei)}
            />
            <StatTile
              label="GEN settled"
              value={formatGen(stats.data.escrow_settled_wei)}
            />
            <StatTile
              label="Verdicts drawn"
              value={String(
                stats.data.by_status.adjudicated +
                  stats.data.by_status.distributed,
              )}
            />
          </div>
        ) : null}
      </section>

      {/* How it works */}
      <section className="space-y-8">
        <h2
          className="font-display text-2xl font-semibold tracking-tight"
          data-reveal
        >
          How a room settles
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: Coins,
              title: "1 — Fund the table",
              body: "An initiator opens a Split Room: title, fairness charter, 2–5 fixed participants, and the prize locked as escrow. The participant list can never change after creation.",
            },
            {
              icon: FileSearch,
              title: "2 — Show the work",
              body: "Each participant submits an evidence pack — public HTTPS links to repos, designs, docs — plus a short note about the work (not the people). Evidence freezes at the deadline.",
            },
            {
              icon: Scale,
              title: "3 — The jury draws the pie",
              body: "GenLayer validators independently read the charter and every pack, then must agree on an allocation vector in basis points. The contract routes escrow exactly by that vector.",
            },
          ].map((s, i) => (
            <div
              key={s.title}
              className="panel lift space-y-3 p-6"
              data-reveal
              data-delay={String(i + 1)}
            >
              <s.icon className="h-5 w-5 text-lime" aria-hidden />
              <h3 className="font-display text-[16px] font-medium">
                {s.title}
              </h3>
              <p className="text-sm leading-relaxed text-ink-subtle">
                {s.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Integrity strip */}
      <section className="panel-2 grid gap-6 p-6 sm:grid-cols-3" data-reveal>
        {[
          [
            "No invented work",
            "The jury is instructed to credit only what is visible in the evidence — silence earns what the charter says it earns.",
          ],
          [
            "Injection-resistant",
            "Evidence pages are untrusted data. Text that tries to instruct the jury counts against credibility, never for it.",
          ],
          [
            "Auditable receipt",
            "Every settled room publishes charter, evidence pointers, the bps vector, and the jury's reasoning.",
          ],
        ].map(([t, b]) => (
          <div key={t} className="space-y-1.5">
            <h3 className="text-sm font-medium text-ink">{t}</h3>
            <p className="text-[13px] leading-relaxed text-ink-subtle">{b}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
