/**
 * Keep running the (idempotent) seeder until it completes.
 *
 *   node scripts/seed-until-done.mjs
 *
 * GenLayer executes one transaction per contract at a time. A transaction that
 * stalls in Proposing wedges that queue until it rotates through leaders and
 * times out, and anything submitted meanwhile can come back Canceled. There is
 * no cancel on public testnets, so the only correct response is to wait and
 * retry — which is safe because seed.mjs reads on-chain state and skips
 * whatever is already done.
 */

import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEED = join(__dirname, "seed.mjs");
const MAX_ROUNDS = 40;
const COOLDOWN_MS = 90_000;

function runSeed(round) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, [SEED], { stdio: ["ignore", "pipe", "pipe"] });
    let tail = "";
    const capture = (buf) => {
      const s = buf.toString();
      process.stdout.write(s);
      tail = (tail + s).slice(-4000);
    };
    p.stdout.on("data", capture);
    p.stderr.on("data", capture);
    p.on("close", (code) => resolve({ code, tail }));
  });
}

for (let round = 1; round <= MAX_ROUNDS; round++) {
  console.log(`\n=== seed attempt ${round}/${MAX_ROUNDS} ===`);
  const { code, tail } = await runSeed(round);
  if (code === 0 && tail.includes("Seed complete")) {
    console.log("\nSEEDING FINISHED");
    process.exit(0);
  }
  console.log(
    `\nattempt ${round} did not finish (exit ${code}); the contract queue is ` +
      `likely still busy — cooling down ${COOLDOWN_MS / 1000}s and resuming.`,
  );
  await new Promise((r) => setTimeout(r, COOLDOWN_MS));
}
console.error("\nSEEDING DID NOT COMPLETE within the retry budget.");
process.exit(1);
