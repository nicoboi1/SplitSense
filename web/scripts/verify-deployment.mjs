/**
 * SplitSense — verify a deployment is live and readable.
 *
 *   node scripts/verify-deployment.mjs [contractAddress] [txHash]
 *
 * Falls back to ../deployment.json when no arguments are given. Polls until
 * the contract answers public reads (a freshly deployed contract is not
 * addressable the instant its tx is Accepted), then prints the state.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, createAccount } from "genlayer-js";
import { testnetBradbury } from "genlayer-js/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, "..", "..");
const RPC = "https://rpc-bradbury.genlayer.com";

let [address, txHash] = process.argv.slice(2);
if (!address) {
  const f = join(rootDir, "deployment.json");
  if (!existsSync(f)) {
    console.error("No address given and deployment.json not found.");
    process.exit(1);
  }
  const meta = JSON.parse(readFileSync(f, "utf8"));
  address = meta.contractAddress;
  txHash = txHash ?? meta.deployTx;
}

const client = createClient({ chain: testnetBradbury, account: createAccount() });
const json = (v) =>
  JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

async function txStatus(hash) {
  if (!hash) return "n/a";
  try {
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
    return r?.result?.status ?? "unknown";
  } catch {
    return "rpc-error";
  }
}

console.log(`Contract: ${address}`);
const ATTEMPTS = 80;
for (let i = 0; i < ATTEMPTS; i++) {
  try {
    const stats = await client.readContract({
      address,
      functionName: "get_stats",
      args: [],
    });
    const rooms = await client.readContract({
      address,
      functionName: "list_rooms",
      args: [0, 5],
    });
    console.log(`\nReads OK.`);
    console.log(`  get_stats:  ${json(stats)}`);
    console.log(`  list_rooms: ${json(rooms)}`);
    process.exit(0);
  } catch (e) {
    const msg = String(e?.details ?? e?.shortMessage ?? e?.message ?? e);
    const status = await txStatus(txHash);
    console.log(
      `  [${i}] tx=${status} — not readable yet (${msg.slice(0, 70)})`,
    );
    await new Promise((r) => setTimeout(r, 15_000));
  }
}
console.error("\nContract never became readable within the polling window.");
process.exit(1);
