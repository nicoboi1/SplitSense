import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAccount } from "wagmi";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { AlertTriangle, Plus, Trash2, Users } from "lucide-react";
import { useTx } from "../hooks/useTx";
import { txCreateRoom, txFund } from "../lib/contract";
import { TxPhaseView } from "../components/ui";
import {
  CONTRACT_ADDRESS,
  MAX_PARTICIPANTS,
  MIN_ESCROW_GEN,
  MIN_PARTICIPANTS,
} from "../config";

const ADDR_RE = /^0x[0-9a-fA-F]{40}$/;

const WINDOW_CHOICES = [
  { label: "1 hour", secs: 3600 },
  { label: "24 hours", secs: 86400 },
  { label: "3 days", secs: 3 * 86400 },
  { label: "7 days", secs: 7 * 86400 },
];

const CHARTER_TEMPLATES: { name: string; text: string }[] = [
  {
    name: "Hackathon",
    text: "Weigh working code and shipped features 50%, design and UX 30%, pitch/demo and docs 20%. Credit only work visible in the evidence. Infrastructure and glue work count as code. If two people collaborated on one artifact, split its credit by their visible commits/edits.",
  },
  {
    name: "Creative collab",
    text: "Weigh original creative output 60%, editing and production 25%, distribution and audience work 15%. Judge drafts, files and published pieces in the evidence. Uncredited or invisible claims earn nothing.",
  },
  {
    name: "OSS spinout",
    text: "Weigh merged code contributions 55%, issue triage/review 20%, docs and community 25%. Use commit history and PR links as the primary signal. Long-standing maintenance counts even without recent commits, when evidenced.",
  },
];

export function CreateRoom() {
  const navigate = useNavigate();
  const { address, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { phase, send, reset } = useTx();

  const [title, setTitle] = useState("");
  const [charter, setCharter] = useState("");
  const [rows, setRows] = useState([
    { addr: "", label: "" },
    { addr: "", label: "" },
  ]);
  const [windowSecs, setWindowSecs] = useState(86400);
  const [escrow, setEscrow] = useState("0.05");
  const [fundNow, setFundNow] = useState(true);
  const busy = phase.kind === "signing" || phase.kind === "tracking";

  const problems = useMemo(() => {
    const list: string[] = [];
    if (title.trim().length < 3) list.push("Give the room a real title.");
    if (charter.trim().length < 20)
      list.push("Write a charter (min 20 characters) — it is what the jury judges against.");
    const addrs = rows.map((r) => r.addr.trim()).filter(Boolean);
    if (addrs.length < MIN_PARTICIPANTS)
      list.push(`At least ${MIN_PARTICIPANTS} participant addresses.`);
    if (addrs.some((a) => !ADDR_RE.test(a)))
      list.push("Every participant address must be a valid 0x… address.");
    const lower = addrs.map((a) => a.toLowerCase());
    if (new Set(lower).size !== lower.length)
      list.push("Participant addresses must be unique.");
    const amt = parseFloat(escrow || "0");
    if (fundNow && (!Number.isFinite(amt) || amt < MIN_ESCROW_GEN))
      list.push(`Escrow must be at least ${MIN_ESCROW_GEN} GEN.`);
    return list;
  }, [title, charter, rows, escrow, fundNow]);

  const submit = async () => {
    if (!isConnected) {
      openConnectModal?.();
      return;
    }
    const participants = rows
      .map((r) => r.addr.trim())
      .filter(Boolean);
    const labels = rows
      .filter((r) => r.addr.trim())
      .map((r, i) => r.label.trim() || `Participant ${i + 1}`);

    const res = await send(async (w) => {
      return txCreateRoom(
        w,
        title.trim(),
        charter.trim(),
        participants,
        labels,
        windowSecs,
      );
    });
    if (!res.ok) return;

    // Room ids are sequential; read back the latest room we initiated is
    // handled on the dashboard — for funding we need the id from the tx
    // result, which GenLayer returns in the receipt. Simplest robust path:
    // fetch the newest room and match by initiator+title client-side.
    try {
      const { fetchRooms } = await import("../lib/contract");
      const { rooms } = await fetchRooms(0, 5);
      const mine = rooms.find(
        (r) =>
          r.title === title.trim() &&
          r.initiator.toLowerCase() === (address ?? "").toLowerCase(),
      );
      if (mine && fundNow) {
        const wei =
          BigInt(Math.round(parseFloat(escrow) * 1e6)) * BigInt(1e12);
        const fres = await send((w) => txFund(w, mine.id, wei));
        if (fres.ok) {
          navigate(`/rooms/${mine.id}`);
          return;
        }
      }
      if (mine) {
        navigate(`/rooms/${mine.id}`);
        return;
      }
    } catch {
      /* fall through to rooms list */
    }
    navigate("/rooms");
  };

  if (!CONTRACT_ADDRESS) {
    return (
      <div className="panel p-8 text-center text-ink-subtle">
        The contract is not deployed yet — creating rooms is disabled.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <header className="space-y-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight">
          Open a split room
        </h1>
        <p className="text-sm text-ink-subtle">
          Define the table once — the participant set is fixed forever at
          creation.
        </p>
      </header>

      <TxPhaseView phase={phase} onDismiss={reset} />

      <section className="panel space-y-5 p-6">
        <div>
          <label className="label" htmlFor="room-title">
            Room title
          </label>
          <input
            id="room-title"
            className="input"
            maxLength={120}
            placeholder="ETHGlobal finals — prize split"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="label !mb-0" htmlFor="room-charter">
              Fairness charter
            </label>
            <div className="flex gap-1.5">
              {CHARTER_TEMPLATES.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  className="cursor-pointer rounded-full border border-hairline px-2.5 py-0.5 text-[12px] text-ink-subtle transition-colors hover:border-hairline-strong hover:text-ink"
                  onClick={() => setCharter(t.text)}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <textarea
            id="room-charter"
            className="input min-h-[120px]"
            maxLength={2000}
            placeholder="How should contribution be weighed? e.g. code 50%, design 30%, GTM 20% — judge only shipped, visible work."
            value={charter}
            onChange={(e) => setCharter(e.target.value)}
          />
          <p className="mt-1 text-[12px] text-ink-tertiary">
            The jury applies this text literally. Weights, exclusions, and
            no-evidence rules all belong here.
          </p>
        </div>

        <fieldset>
          <legend className="label flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" aria-hidden /> Participants (
            {MIN_PARTICIPANTS}–{MAX_PARTICIPANTS}, fixed at creation)
          </legend>
          <div className="space-y-2">
            {rows.map((r, i) => (
              <div key={i} className="flex gap-2">
                <label className="sr-only" htmlFor={`p-addr-${i}`}>
                  Participant {i + 1} address
                </label>
                <input
                  id={`p-addr-${i}`}
                  className="input flex-[3] font-mono !text-[13px]"
                  placeholder="0x…"
                  value={r.addr}
                  onChange={(e) =>
                    setRows(
                      rows.map((x, j) =>
                        j === i ? { ...x, addr: e.target.value } : x,
                      ),
                    )
                  }
                />
                <label className="sr-only" htmlFor={`p-label-${i}`}>
                  Participant {i + 1} display name
                </label>
                <input
                  id={`p-label-${i}`}
                  className="input flex-[2]"
                  maxLength={40}
                  placeholder={`Name (optional)`}
                  value={r.label}
                  onChange={(e) =>
                    setRows(
                      rows.map((x, j) =>
                        j === i ? { ...x, label: e.target.value } : x,
                      ),
                    )
                  }
                />
                {rows.length > MIN_PARTICIPANTS && (
                  <button
                    type="button"
                    className="btn-ghost !px-2"
                    onClick={() => setRows(rows.filter((_, j) => j !== i))}
                    aria-label={`Remove participant ${i + 1}`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            ))}
            {rows.length < MAX_PARTICIPANTS && (
              <button
                type="button"
                className="btn-ghost !px-2 text-[13px]"
                onClick={() => setRows([...rows, { addr: "", label: "" }])}
              >
                <Plus className="h-4 w-4" aria-hidden /> Add participant
              </button>
            )}
          </div>
          {address && (
            <button
              type="button"
              className="mt-2 cursor-pointer text-[12.5px] text-lime hover:text-lime-strong transition-colors"
              onClick={() => {
                const empty = rows.findIndex((r) => !r.addr.trim());
                const next = [...rows];
                const row = { addr: address, label: "Me" };
                if (empty >= 0) next[empty] = row;
                else if (next.length < MAX_PARTICIPANTS) next.push(row);
                setRows(next);
              }}
            >
              + add my connected address
            </button>
          )}
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="room-window">
              Evidence window
            </label>
            <select
              id="room-window"
              className="input cursor-pointer"
              value={windowSecs}
              onChange={(e) => setWindowSecs(Number(e.target.value))}
            >
              {WINDOW_CHOICES.map((w) => (
                <option key={w.secs} value={w.secs}>
                  {w.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="room-escrow">
              Prize escrow (GEN)
            </label>
            <input
              id="room-escrow"
              className="input tnum"
              type="number"
              min={MIN_ESCROW_GEN}
              step="0.01"
              value={escrow}
              onChange={(e) => setEscrow(e.target.value)}
              disabled={!fundNow}
            />
            <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[12.5px] text-ink-subtle">
              <input
                type="checkbox"
                checked={fundNow}
                onChange={(e) => setFundNow(e.target.checked)}
                className="accent-[color:var(--lime)]"
              />
              fund immediately after creating (two transactions)
            </label>
          </div>
        </div>
      </section>

      {problems.length > 0 && (
        <div className="panel-2 space-y-1.5 p-4" role="alert">
          {problems.map((p) => (
            <p
              key={p}
              className="flex items-center gap-2 text-[13px] text-amber"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {p}
            </p>
          ))}
        </div>
      )}

      <div className="flex items-center justify-end gap-3">
        <p className="mr-auto text-[12px] text-ink-tertiary">
          Creating a room costs only testnet gas — the prize escrow moves when
          you fund it.
        </p>
        <button
          type="button"
          className="btn-primary"
          disabled={busy || problems.length > 0}
          onClick={submit}
        >
          {isConnected ? "Create split room" : "Connect wallet to create"}
        </button>
      </div>
    </div>
  );
}
