/**
 * SplitSense — demo seeding (idempotent / resumable).
 *
 *   node scripts/seed.mjs        (run from web/, AFTER deploy)
 *
 * Creates credible demo rooms in distinct lifecycle states so the product
 * surface shows real on-chain variety — never "Test Listing" style content:
 *   A. a fully adjudicated showcase room (jury verdict + a claimed share)
 *   B. an evidence_open room with packs still arriving
 *
 * The network is slow and frequently applies backpressure, so every step is
 * re-entrant: the script reads current on-chain state and skips whatever is
 * already done.
 *
 * Creation is the one step that is NOT safe to blind-retry: a create_room whose
 * transaction is still in flight is invisible to a state read, so an immediate
 * retry produces a duplicate room (this happened — seven of them). After a
 * failed create, `waitForRoom` polls for the room to appear before allowing
 * another attempt. Use scripts/cleanup-duplicates.mjs if duplicates exist.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, createAccount, generatePrivateKey } from "genlayer-js";
import { testnetAsimov, testnetBradbury } from "genlayer-js/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..", "..");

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
console.log(`Network:  ${chain.name ?? deployment.networkKey}`);
console.log(`Contract: ${ADDR}\n`);

const deployer = createAccount(pk);
const client = createClient({ chain, account: deployer });

/* ------------------------------------------------ participant burners ---- */

const accountsFile = join(rootDir, ".gen-test-accounts.json");
const stored = existsSync(accountsFile)
  ? JSON.parse(readFileSync(accountsFile, "utf8"))
  : {};
let changed = false;
for (const name of ["alice", "bob"]) {
  if (!stored[name]) {
    stored[name] = generatePrivateKey();
    changed = true;
  }
}
if (changed) writeFileSync(accountsFile, JSON.stringify(stored, null, 2));

const alice = createAccount(stored.alice);
const bob = createAccount(stored.bob);
const aliceClient = createClient({ chain, account: alice });
const bobClient = createClient({ chain, account: bob });

const CLIENTS = { deployer: client, alice: aliceClient, bob: bobClient };
const ADDRS = { deployer: deployer.address, alice: alice.address, bob: bob.address };

/* ---------------------------------------------------------- primitives --- */

/** A plain value transfer is an ordinary EVM tx, not a GenLayer consensus tx,
 *  so it never reports an ACCEPTED GenLayer status — watch the balance. */
async function ensureGas(addr, min = 15n * 10n ** 16n, topup = 3n * 10n ** 17n) {
  const before = await client.getBalance({ address: addr });
  if (before >= min) return;
  console.log(`Topping up ${addr}…`);
  await client.sendTransaction({ to: addr, value: topup });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    if ((await client.getBalance({ address: addr })) > before) {
      console.log(`  funded`);
      return;
    }
  }
  throw new Error(`Top-up for ${addr} never landed`);
}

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

const TERMINAL_BAD = ["Undetermined", "LeaderTimeout", "ValidatorsTimeout", "Canceled"];

/**
 * Submit a write and wait for it to settle. Backpressure on submission is
 * transient (the tx was never accepted, so a retry cannot duplicate it);
 * once submitted we poll the status ourselves so slow consensus does not
 * abort the run.
 */
async function write(who, functionName, args, value = 0n, waitMinutes = 30) {
  const c = CLIENTS[who];
  let hash;
  for (let attempt = 0; ; attempt++) {
    try {
      hash = await c.writeContract({ address: ADDR, functionName, args, value });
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
  process.stdout.write(`  ${who}.${functionName} → ${hash.slice(0, 12)}… `);
  const deadline = Date.now() + waitMinutes * 60_000;
  let last = "";
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 5000));
    const s = await txStatus(hash);
    if (s !== last) {
      process.stdout.write(`${s} `);
      last = s;
    }
    if (s === "Accepted" || s === "Finalized" || s === "ReadyToFinalize") {
      console.log("✓");
      return hash;
    }
    if (TERMINAL_BAD.includes(s)) {
      // Observed on a congested node: a transaction can report Canceled and
      // still be progressing (one submit_evidence reported Canceled here and
      // later reached Finalized). Confirm the status is stable before giving
      // up, so a slow-but-live transaction is not abandoned.
      await new Promise((r) => setTimeout(r, 30_000));
      const again = await txStatus(hash);
      if (TERMINAL_BAD.includes(again)) {
        console.log("✗");
        throw new Error(`${functionName} ended as ${again}`);
      }
      process.stdout.write(`(recovered: ${again}) `);
      last = again;
    }
  }
  console.log("(timeout)");
  throw new Error(`${functionName} did not settle within ${waitMinutes} minutes`);
}

/**
 * After a create_room attempt that did not visibly settle, its transaction may
 * still be in flight. Poll for the room before letting the caller retry —
 * re-submitting while the first one lands is what creates duplicates.
 */
async function waitForRoom(title, minutes = 20) {
  const deadline = Date.now() + minutes * 60_000;
  while (Date.now() < deadline) {
    const id = await findRoom(title);
    if (id !== null) return id;
    process.stdout.write("~");
    await new Promise((r) => setTimeout(r, 20_000));
  }
  return null;
}

/** Find a room by exact title (ignoring cancelled ones), or null. */
async function findRoom(title) {
  const { total } = await read("list_rooms", [0, 1]);
  for (let off = 0; off < Number(total); off += 20) {
    const page = await read("list_rooms", [off, 20]);
    const hit = page.rooms.find(
      (r) => String(r.title) === title && String(r.status) !== "cancelled",
    );
    if (hit) return Number(hit.id);
  }
  return null;
}

const getRoom = (id) => read("get_room", [id]);
const hasPack = (room, who) =>
  room.participants.some(
    (p) =>
      String(p.address).toLowerCase() === ADDRS[who].toLowerCase() &&
      Number(p.submitted_at) > 0,
  );
const isReady = (room, who) =>
  room.participants.some(
    (p) =>
      String(p.address).toLowerCase() === ADDRS[who].toLowerCase() && p.ready,
  );

/* ------------------------------------------------------------- room A ---- */

// Each write on a public testnet can take many minutes (consensus plus
// backpressure), so the evidence window must be generous — a short window
// closes before the seeding writes even land, and `submit_evidence` then
// correctly rejects with "[EXPECTED] evidence deadline has passed".
const EVIDENCE_WINDOW_SECS = 86400; // 24h

const TITLE_A = "Open-data hackathon — Nightwatch team prize";
const CHARTER_A =
  "Weigh working code and shipped features 50%, data pipeline and infra 30%, " +
  "design, docs and demo 20%. Judge only work visible in the evidence links; " +
  "commit history outweighs prose claims. A participant with no verifiable " +
  "evidence receives 0.";

const EVIDENCE_A = {
  deployer: {
    urls: [
      "https://raw.githubusercontent.com/genlayerlabs/genlayer-py/main/README.md",
      "https://raw.githubusercontent.com/genlayerlabs/genlayer-js/main/README.md",
    ],
    note:
      "Core contract logic, the consensus integration and the CI pipeline. " +
      "Both repos show the shipped modules and the commit trail.",
  },
  alice: {
    urls: [
      "https://raw.githubusercontent.com/genlayerlabs/genlayer-testing-suite/main/README.md",
    ],
    note: "Built the ingestion pipeline and the validation harness documented here.",
  },
  bob: {
    urls: ["https://example.com/"],
    note: "Deck, landing copy and the live demo run-through.",
  },
};

/**
 * A funded room whose evidence window closed with zero packs can never be
 * adjudicated. The initiator can still cancel it (the contract permits cancel
 * only while no evidence exists), which refunds the escrow and frees the title
 * for a fresh room.
 */
async function retireIfDead(id) {
  if (id === null) return null;
  const room = await getRoom(id);
  const packs = room.participants.filter((p) => Number(p.submitted_at) > 0).length;
  const expired = Date.now() / 1000 > Number(room.evidence_deadline);
  if (room.status === "evidence_open" && expired && packs === 0) {
    console.log(`  room #${id}: window closed with no evidence — cancelling for a refund`);
    await write("deployer", "cancel", [id]);
    return null;
  }
  return id;
}

async function seedRoomA() {
  console.log("Room A — adjudicated showcase");
  let id = await retireIfDead(await findRoom(TITLE_A));
  if (id === null) {
    try {
      await write("deployer", "create_room", [
      TITLE_A,
      CHARTER_A,
      [ADDRS.deployer, ADDRS.alice, ADDRS.bob],
      ["Priya (lead dev)", "Alice (data)", "Bob (design & demo)"],
      EVIDENCE_WINDOW_SECS,
      ]);
    } catch (e) {
      console.log(`  create_room did not settle (${e.message}) — waiting to see if it lands`);
    }
    id = await waitForRoom(TITLE_A);
    if (id === null) throw new Error("room A was not created");
  } else {
    console.log(`  reusing room #${id}`);
  }

  let room = await getRoom(id);
  if (room.status === "draft") {
    await write("deployer", "fund", [id], 5n * 10n ** 16n);
    room = await getRoom(id);
  }

  const windowClosed = () =>
    Date.now() / 1000 > Number(room.evidence_deadline);

  if (room.status === "evidence_open" && !windowClosed()) {
    for (const who of ["deployer", "alice", "bob"]) {
      room = await getRoom(id);
      if (room.status !== "evidence_open" || windowClosed()) break;
      if (!hasPack(room, who)) {
        await write(who, "submit_evidence", [
          id,
          EVIDENCE_A[who].urls,
          EVIDENCE_A[who].note,
        ]);
      } else {
        console.log(`  ${who}: pack already submitted`);
      }
    }
    for (const who of ["deployer", "alice", "bob"]) {
      room = await getRoom(id);
      if (room.status !== "evidence_open" || windowClosed()) break;
      if (!hasPack(room, who)) continue;
      if (!isReady(room, who)) {
        await write(who, "mark_ready", [id]);
      } else {
        console.log(`  ${who}: already ready`);
      }
    }
    room = await getRoom(id);
  }

  // Once the window has closed, evidence is frozen: the room can no longer
  // accept packs, but `adjudicate` freezes it and judges whatever arrived.
  // A room where only some participants were heard is a legitimate — and
  // instructive — demo state: it shows "no evidence submitted" as distinct
  // from "evidence judged weak".
  if (room.status === "evidence_open" && windowClosed()) {
    const packs = room.participants.filter((p) => Number(p.submitted_at) > 0).length;
    console.log(
      `  evidence window closed with ${packs}/${room.participants.length} packs — going straight to the jury`,
    );
  }

  // `adjudicate` accepts a ready room, and also an evidence_open room whose
  // window has closed (it freezes the evidence itself).
  if (room.status === "ready" || (room.status === "evidence_open" && windowClosed())) {
    console.log("  adjudicating — real multi-model consensus, this is slow…");
    await write("deployer", "adjudicate", [id], 0n, 25);
    room = await getRoom(id);
  }

  if (room.status === "adjudicated" || room.status === "distributed") {
    const shares = room.participants
      .map((p) => `${p.label}: ${(Number(p.bps) / 100).toFixed(2)}%`)
      .join(", ");
    console.log(`  verdict → ${shares}`);
    console.log(`  summary: ${String(room.summary).slice(0, 120)}…`);
    // Claim one share so the UI shows both claimed and unclaimed states.
    const mine = room.participants.find(
      (p) => String(p.address).toLowerCase() === ADDRS.alice.toLowerCase(),
    );
    if (mine && Number(mine.payout_wei) > 0 && !mine.paid) {
      await write("alice", "claim", [id]);
    }
  }
  console.log(`Room A #${id}: ${(await getRoom(id)).status}\n`);
  return id;
}

/* ------------------------------------------------------------- room B ---- */

const TITLE_B = "Indie game jam — soundtrack & art revenue";
const CHARTER_B =
  "Original creative output 60%, integration and polish 25%, publishing and " +
  "store work 15%. Credit only files, commits and published pages present in " +
  "the evidence.";

async function seedRoomB() {
  console.log("Room B — evidence open");
  let id = await retireIfDead(await findRoom(TITLE_B));
  if (id === null) {
    try {
      await write("deployer", "create_room", [
        TITLE_B,
        CHARTER_B,
        [ADDRS.alice, ADDRS.bob],
        ["Alice (composer)", "Bob (pixel art)"],
        EVIDENCE_WINDOW_SECS,
      ]);
    } catch (e) {
      console.log(`  create_room did not settle (${e.message}) — waiting to see if it lands`);
    }
    id = await waitForRoom(TITLE_B);
    if (id === null) throw new Error("room B was not created");
  } else {
    console.log(`  reusing room #${id}`);
  }

  let room = await getRoom(id);
  if (room.status === "draft") {
    await write("deployer", "fund", [id], 3n * 10n ** 16n);
    room = await getRoom(id);
  }
  if (room.status === "evidence_open" && !hasPack(room, "alice")) {
    await write("alice", "submit_evidence", [
      id,
      ["https://example.com/"],
      "Six-track OST stems and the mastering notes.",
    ]);
  }
  room = await getRoom(id);
  const packs = room.participants.filter((p) => Number(p.submitted_at) > 0).length;
  console.log(
    `Room B #${id}: ${room.status} — ${packs}/${room.participants.length} packs in\n`,
  );
  return id;
}

/* ----------------------------------------------------------------- run --- */

await ensureGas(alice.address);
await ensureGas(bob.address);

await seedRoomA();
await seedRoomB();

const stats = await read("get_stats", []);
console.log("Seed complete.");
console.log(`  rooms: ${stats.total_rooms}`);
console.log(`  by status: ${JSON.stringify(stats.by_status)}`);
