/** Formatting helpers. u256 values arrive as BigInt — coerce before math. */

export function formatGen(wei: bigint | number, digits = 3): string {
  const n = Number(typeof wei === "bigint" ? wei : BigInt(Math.trunc(wei)));
  const gen = n / 1e18;
  if (gen === 0) return "0";
  if (gen < 0.001) return gen.toExponential(1);
  return gen.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

/** 4500 bps -> "45.00%" (contracts carry integers only; render as percent). */
export function formatBps(bps: number): string {
  return (bps / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }) + "%";
}

export function shortAddr(addr: string): string {
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

export function sameAddr(a?: string | null, b?: string | null): boolean {
  return !!a && !!b && a.toLowerCase() === b.toLowerCase();
}

export function formatDate(unixSecs: number): string {
  if (!unixSecs) return "—";
  return new Date(unixSecs * 1000).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function timeLeft(deadlineSecs: number, nowMs = Date.now()): {
  label: string;
  over: boolean;
  urgent: boolean;
} {
  const diff = deadlineSecs * 1000 - nowMs;
  if (diff <= 0) return { label: "window closed", over: true, urgent: false };
  const mins = Math.floor(diff / 60000);
  const urgent = mins < 120;
  if (mins < 60) return { label: `${mins}m left`, over: false, urgent };
  const hours = Math.floor(mins / 60);
  if (hours < 48)
    return { label: `${hours}h ${mins % 60}m left`, over: false, urgent };
  return {
    label: `${Math.floor(hours / 24)}d left`,
    over: false,
    urgent: false,
  };
}

export function windowLabel(secs: number): string {
  if (secs % 86400 === 0) {
    const d = secs / 86400;
    return d === 1 ? "1 day" : `${d} days`;
  }
  if (secs % 3600 === 0) {
    const h = secs / 3600;
    return h === 1 ? "1 hour" : `${h} hours`;
  }
  return `${Math.round(secs / 60)} minutes`;
}

/** Deterministic hue from an address — participant identity color. */
export function addressHue(addr: string): number {
  let h = 0;
  const s = addr.toLowerCase();
  for (let i = 2; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return h % 360;
}

/** Initials from a display name, ignoring punctuation and parenthetical roles
 *  — "Priya (lead dev)" is P, not "P(". */
export function initials(label: string): string {
  const words = label
    .replace(/\(.*?\)/g, " ")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 2);
  return words.map((w) => w[0].toUpperCase()).join("") || "?";
}
