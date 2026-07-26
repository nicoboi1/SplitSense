/**
 * Cancel duplicate / abandoned demo rooms.
 *
 *   node scripts/cleanup-duplicates.mjs [--dry-run]
 *
 * Retrying a create_room whose transaction was still in flight produced
 * several identical rooms. The contract only allows the initiator to cancel a
 * room while it holds no evidence, which is exactly the case for these — and
 * cancelling refunds the escrow in full.
 *
 * Keeps, per title, the "best" room: the one furthest through the lifecycle,
 * breaking ties by evidence count then escrow. Everything else with zero
 * evidence packs is cancelled. A room with evidence is never touched.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, createAccount } from "genlayer-js";
import { testnetAsimov, testnetBradbury } from "genlayer-js/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..", "..");
const DRY = process.argv.includes("--dry-run");

function loadEnv(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].trim();
  }
  return out;
}

const env = { ...loadEnv(join(rootDir, ".env")), ...process.env };
const pk = env.ACCOUNT_PRIVATE_KEY;
if (!pk) {
  console.error("ACCOUNT_PRIVATE_KEY missing in .env");
  process.exit(1);
}

const deployment = JSON.parse(
  readFileSync(join(rootDir, "deployment.json"), "utf8"),
);
const ADDR = deployment.contractAddress;
const chain =
  String(deployment.networkKey ?? "bradbury").toLowerCase() === "asimov"
    ? testnetAsimov
    : testnetBradbury;
const RPC = chain.rpcUrls.default.http[0];
const client = createClient({ chain, account: createAccount(pk) });

const read = (fn, args = []) =>
  client.readContract({ address: ADDR, functionName: fn, args });

async function txStatus(hash) {
  const r = await fetch(RPC, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "gen_getTransactionStatus",
      params: [{ txId: hash }],
    }),
  }).then((r) => r.json());
  return String(r?.result?.status ?? "Unknown");
}

const SETTLED = ["Accepted", "Finalized", "ReadyToFinalize"];
const BAD = ["Undetermined", "LeaderTimeout", "ValidatorsTimeout", "Canceled"];

async function cancelRoom(id) {
  let hash;
  for (let attempt = 0; ; attempt++) {
    try {
      hash = await client.writeContract({
        address: ADDR,
        functionName: "cancel",
        args: [id],
      });
      break;
    } catch (e) {
      const msg = String(e?.details ?? e?.message ?? e);
      if (!/backpressure|not currently accepting|ETIMEDOUT|ECONNRESET/.test(msg) || attempt > 40) {
        throw e;
      }
      process.stdout.write(".");
      await new Promise((r) => setTimeout(r, 15000));
    }
  }
  process.stdout.write(` cancel #${id} → ${hash.slice(0, 12)}… `);
  const deadline = Date.now() + 25 * 60_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5000));
    const s = await txStatus(hash);
    if (SETTLED.includes(s)) {
      console.log("✓");
      return true;
    }
    if (BAD.includes(s)) {
      await new Promise((r) => setTimeout(r, 30_000));
      if (BAD.includes(await txStatus(hash))) {
        console.log(`✗ (${s})`);
        return false;
      }
    }
    // The room state is the real answer: a cancel that landed shows up here
    // even if the status endpoint is lagging.
    if (String((await read("get_room", [id])).status) === "cancelled") {
      console.log("✓ (confirmed on state)");
      return true;
    }
  }
  console.log("(timeout)");
  return false;
}

const LIFECYCLE = [
  "cancelled",
  "draft",
  "evidence_open",
  "ready",
  "adjudicated",
  "distributed",
];

const stats = await read("get_stats", []);
const total = Number(stats.total_rooms);
const rooms = [];
for (let i = 1; i <= total; i++) {
  const r = await read("get_room", [i]);
  rooms.push({
    id: i,
    title: String(r.title),
    status: String(r.status),
    escrow: BigInt(r.escrow_wei),
    packs: r.participants.filter((p) => Number(p.submitted_at) > 0).length,
  });
}

const byTitle = new Map();
for (const r of rooms) {
  if (r.status === "cancelled") continue;
  const list = byTitle.get(r.title) ?? [];
  list.push(r);
  byTitle.set(r.title, list);
}

const doomed = [];
for (const [title, list] of byTitle) {
  if (list.length < 2) continue;
  const score = (r) =>
    [LIFECYCLE.indexOf(r.status), r.packs, Number(r.escrow)];
  const best = list.reduce((a, b) => {
    const [sa, pa, ea] = score(a);
    const [sb, pb, eb] = score(b);
    return sb > sa || (sb === sa && (pb > pa || (pb === pa && eb > ea))) ? b : a;
  });
  console.log(`"${title.slice(0, 46)}": keeping #${best.id} (${best.status}, ${best.packs} packs)`);
  for (const r of list) {
    if (r.id === best.id) continue;
    if (r.packs > 0) {
      console.log(`  #${r.id} has evidence — leaving it alone`);
      continue;
    }
    doomed.push(r);
  }
}

if (!doomed.length) {
  console.log("\nNothing to clean up.");
  process.exit(0);
}

console.log(
  `\nCancelling ${doomed.length} duplicate room(s): ${doomed.map((r) => "#" + r.id).join(", ")}`,
);
const refund = doomed.reduce((s, r) => s + r.escrow, 0n);
console.log(`Refund to the initiator: ${Number(refund) / 1e18} GEN\n`);

if (DRY) {
  console.log("(dry run — nothing sent)");
  process.exit(0);
}

let ok = 0;
for (const r of doomed) {
  const room = await read("get_room", [r.id]);
  if (String(room.status) === "cancelled") {
    console.log(` #${r.id} already cancelled`);
    ok++;
    continue;
  }
  if (await cancelRoom(r.id)) ok++;
}

const after = await read("get_stats", []);
console.log(`\nCancelled ${ok}/${doomed.length}.`);
console.log(`Rooms by status: ${JSON.stringify(after.by_status)}`);
