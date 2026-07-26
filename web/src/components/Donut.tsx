import { useEffect, useMemo, useRef, useState } from "react";
import { addressHue, formatBps } from "../lib/format";
import type { Participant } from "../lib/types";

const TAU = Math.PI * 2;

/**
 * The verdict donut — SplitSense's signature moment. Gold slices sweep into
 * place as the allocation vector lands; each slice carries the participant's
 * identity hue on its edge. Instant render under prefers-reduced-motion.
 */
export function Donut({
  participants,
  size = 300,
  animate = true,
}: {
  participants: Participant[];
  size?: number;
  animate?: boolean;
}) {
  const reduced = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );
  const [t, setT] = useState(animate && !reduced ? 0 : 1);
  const raf = useRef(0);

  useEffect(() => {
    if (!animate || reduced) {
      setT(1);
      return;
    }
    const start = performance.now();
    const dur = 1400;
    const tick = (now: number) => {
      const x = Math.min(1, (now - start) / dur);
      // easeOutCubic
      setT(1 - Math.pow(1 - x, 3));
      if (x < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [animate, reduced, participants]);

  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size / 2 - 6;
  const rInner = rOuter * 0.62;

  const withBps = participants.filter((p) => p.bps > 0);
  const total = withBps.reduce((s, p) => s + p.bps, 0) || 1;

  let acc = -Math.PI / 2; // start at 12 o'clock
  const slices = withBps.map((p, i) => {
    const frac = (p.bps / total) * t;
    const a0 = acc;
    const a1 = acc + frac * TAU;
    acc = a1 + (t >= 1 ? 0.014 : 0.014 * t); // hairline gap between slices
    const hue = addressHue(p.address);
    return { p, i, a0, a1, hue };
  });

  const arcPath = (a0: number, a1: number) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const x0o = cx + rOuter * Math.cos(a0);
    const y0o = cy + rOuter * Math.sin(a0);
    const x1o = cx + rOuter * Math.cos(a1);
    const y1o = cy + rOuter * Math.sin(a1);
    const x1i = cx + rInner * Math.cos(a1);
    const y1i = cy + rInner * Math.sin(a1);
    const x0i = cx + rInner * Math.cos(a0);
    const y0i = cy + rInner * Math.sin(a0);
    return [
      `M ${x0o} ${y0o}`,
      `A ${rOuter} ${rOuter} 0 ${large} 1 ${x1o} ${y1o}`,
      `L ${x1i} ${y1i}`,
      `A ${rInner} ${rInner} 0 ${large} 0 ${x0i} ${y0i}`,
      "Z",
    ].join(" ");
  };

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      style={{ maxWidth: size }}
      role="img"
      aria-label={`Allocation: ${withBps
        .map((p) => `${p.label} ${formatBps(p.bps)}`)
        .join(", ")}`}
    >
      {/* base track */}
      <circle
        cx={cx}
        cy={cy}
        r={(rOuter + rInner) / 2}
        fill="none"
        stroke="var(--surface-3)"
        strokeWidth={rOuter - rInner}
      />
      {slices.map(({ p, a0, a1, hue }) =>
        a1 > a0 ? (
          <g key={p.address}>
            <path
              d={arcPath(a0, a1)}
              fill={`hsl(${44 + ((hue % 5) - 2) * 4} ${58 + (hue % 3) * 6}% ${
                56 + (hue % 4) * 4
              }%)`}
              opacity={0.92}
            />
            <path
              d={arcPath(a0, a1)}
              fill="none"
              stroke={`hsl(${hue} 50% 60%)`}
              strokeWidth={1.6}
              opacity={0.9}
            />
          </g>
        ) : null,
      )}
      {/* center */}
      <circle cx={cx} cy={cy} r={rInner - 4} fill="var(--surface-1)" />
      <text
        x={cx}
        y={cy - 8}
        textAnchor="middle"
        className="tnum"
        style={{
          fill: "var(--lime)",
          font: `600 ${size * 0.1}px 'Space Grotesk Variable', sans-serif`,
        }}
      >
        {withBps.length}
      </text>
      <text
        x={cx}
        y={cy + size * 0.06}
        textAnchor="middle"
        style={{
          fill: "var(--ink-subtle)",
          font: `500 ${size * 0.042}px 'Inter Variable', sans-serif`,
          letterSpacing: "0.12em",
          textTransform: "uppercase" as const,
        }}
      >
        {withBps.length === 1 ? "share drawn" : "shares drawn"}
      </text>
    </svg>
  );
}
