/**
 * SplitSense — Bradbury deployment script.
 *
 * Usage:  node scripts/deploy.mjs          (run from the web/ directory)
 *
 * Reads ACCOUNT_PRIVATE_KEY from the repository root .env (never printed),
 * deploys contracts/splitsense.py, waits for acceptance, verifies a read,
 * then writes non-secret metadata to ../deployment.json and the address to
 * web/.env.local for the frontend build.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient, createAccount } from "genlayer-js";
import { testnetBradbury, testnetAsimov } from "genlayer-js/chains";

const __dirname = dirname(fileURLToPath(import.meta.url));
const webDir = join(__dirname, "..");
const rootDir = join(webDir, "..");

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

if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
  console.error(
    "ACCOUNT_PRIVATE_KEY missing or malformed in .env (expected 0x + 64 hex chars).",
  );
  console.error("Fund the burner at https://testnet-faucet.genlayer.foundation/ first.");
  process.exit(1);
}

// Guard against an accidental second deploy: a re-run would orphan the live
// contract and every room already in it.
const deploymentFile = join(rootDir, "deployment.json");
if (existsSync(deploymentFile) && !process.argv.includes("--force")) {
  const prev = JSON.parse(readFileSync(deploymentFile, "utf8"));
  console.error(
    `deployment.json already records ${prev.contractAddress} (deployed ${prev.deployedAt}).`,
  );
  console.error("Pass --force to deploy a fresh instance anyway.");
  process.exit(1);
}

// Network selection. Both GenLayer testnets report chain id 4221, but they
// keep separate GenVM state. Pass --asimov (or GENLAYER_NETWORK=asimov) to
// target Asimov; Bradbury stays the default.
const useAsimov =
  process.argv.includes("--asimov") || process.env.GENLAYER_NETWORK === "asimov";
const chain = useAsimov ? testnetAsimov : testnetBradbury;
const NETWORK = useAsimov ? "asimov" : "bradbury";
const RPC_URL = chain.rpcUrls.default.http[0];
const EXPLORER =
  chain.blockExplorers?.default?.url ??
  (useAsimov
    ? "https://explorer-asimov.genlayer.com"
    : "https://explorer-bradbury.genlayer.com");

const account = createAccount(pk);
const client = createClient({ chain, account });

console.log(`Network:  ${chain.name ?? NETWORK} (${RPC_URL})`);

// A node whose GenVM state sync has stalled still ACCEPTS deploys and reports
// success — the contract then reads as "not found" forever. Refuse to deploy
// into that hole.
try {
  const sync = await fetch(RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "gen_syncing", params: [] }),
  }).then((r) => r.json());
  const behind = Number(sync?.result?.blocksBehind ?? 0);
  console.log(`Sync:     ${behind} blocks behind`);
  if (behind > 1000) {
    console.error(
      `
This RPC node is ${behind} blocks behind on GenVM state. A deploy would be ` +
        `accepted by consensus but stay permanently unreadable.
Wait for the node to ` +
        `catch up, or target the other testnet with --asimov / GENLAYER_NETWORK=asimov.`,
    );
    process.exit(1);
  }
} catch (e) {
  console.warn(`Sync check skipped (${e?.message ?? e}) — continuing.`);
}

console.log(`Deployer: ${account.address}`);

// --- balance check (never proceeds with an unfunded burner) -----------------
try {
  const bal = await client.getBalance({ address: account.address });
  const gen = Number(bal) / 1e18;
  console.log(`Balance:  ${gen.toFixed(4)} GEN`);
  if (gen < 0.05) {
    console.error(
      "Balance too low to deploy safely. Top up at https://testnet-faucet.genlayer.foundation/",
    );
    process.exit(1);
  }
} catch (e) {
  console.warn(`Balance check skipped (${e?.message ?? e}) — continuing.`);
}

// --- deploy -----------------------------------------------------------------
const code = readFileSync(join(rootDir, "contracts", "splitsense.py"));

// Pre-flight the runner header. The GenVM parses it byte-exactly: a CR, a
// stray comment, or a missing Depends line makes it reject the upload with
// `invalid_contract`. The deploy transaction still reaches consensus and
// reports success, so the failure only surfaces later as "contract not found"
// on every read. genvm-lint does NOT catch this — check it here.
const header = code.subarray(0, 400).toString("utf8");
if (code.includes(0x0d)) {
  console.error(
    "Contract file contains CR bytes (CRLF line endings). The GenVM rejects " +
      "the header and the deploy fails silently. Convert the file to LF first.",
  );
  process.exit(1);
}
const dependsMatch = header.match(/^#\s*\{[^\n]*"Depends"\s*:\s*"([^"]+)"/m);
if (!dependsMatch) {
  console.error("No `# { \"Depends\": \"…\" }` runner header found in the contract.");
  process.exit(1);
}
if (/py-genlayer:(test|latest)\b/.test(dependsMatch[1])) {
  console.error(`Runner alias '${dependsMatch[1]}' is rejected by all GenLayer networks — pin a version hash.`);
  process.exit(1);
}

console.log(`Runner: ${dependsMatch[1]}`);
console.log(`Contract source: ${code.length} bytes. Deploying…`);

/**
 * Bradbury nodes reject submissions with `pipeline backpressure` when the
 * sequencer is saturated. That is transient and safe to retry: the tx was
 * never accepted, so no duplicate can be created.
 */
async function submitWithBackpressureRetry(fn, label, maxWaitMs = 20 * 60_000) {
  const start = Date.now();
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (e) {
      const msg = String(e?.details ?? e?.message ?? e);
      const transient =
        msg.includes("backpressure") ||
        msg.includes("not currently accepting") ||
        msg.includes("ETIMEDOUT") ||
        msg.includes("ECONNRESET") ||
        msg.includes("502") ||
        msg.includes("503");
      if (!transient || Date.now() - start > maxWaitMs) throw e;
      attempt += 1;
      const waitMs = Math.min(60_000, 5_000 * attempt);
      console.log(
        `  ${label}: node busy (attempt ${attempt}) — retrying in ${waitMs / 1000}s…`,
      );
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}

const txHash = await submitWithBackpressureRetry(
  () => client.deployContract({ code, args: [] }),
  "deploy",
);
console.log(`Deploy tx: ${txHash}`);
console.log("Waiting for ACCEPTED status (this can take a minute)…");

const receipt = await client.waitForTransactionReceipt({
  hash: txHash,
  status: "ACCEPTED",
  interval: 4000,
  retries: 90,
});

// Bradbury returns the new contract address as the tx recipient (and again in
// the decoded deploy payload).
const contractAddress =
  receipt?.txDataDecoded?.contractAddress ??
  receipt?.recipient ??
  receipt?.data?.contract_address ??
  null;

if (!contractAddress) {
  console.error("Could not find contract address in the receipt:");
  console.error(
    JSON.stringify(receipt, (_k, v) =>
      typeof v === "bigint" ? v.toString() : v, 2,
    ).slice(0, 2000),
  );
  process.exit(1);
}
console.log(`Contract address: ${contractAddress}`);

// --- verify a public read ---------------------------------------------------
const stats = await client.readContract({
  address: contractAddress,
  functionName: "get_stats",
  args: [],
});
console.log(`Read check get_stats(): total_rooms=${stats?.total_rooms}`);

// --- persist non-secret metadata -------------------------------------------
const meta = {
  app: "SplitSense",
  network: chain.name ?? NETWORK,
  networkKey: NETWORK,
  chainId: chain.id ?? 4221,
  rpc: RPC_URL,
  explorer: EXPLORER,
  contractAddress,
  deployTx: txHash,
  deployer: account.address,
  runner: "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6",
  deployedAt: new Date().toISOString(),
};
writeFileSync(
  join(rootDir, "deployment.json"),
  JSON.stringify(meta, null, 2) + "\n",
);

const envLocal = join(webDir, ".env.local");
const existing = existsSync(envLocal)
  ? readFileSync(envLocal, "utf8")
      .split(/\r?\n/)
      .filter(
        (l) =>
          !l.startsWith("VITE_CONTRACT_ADDRESS=") &&
          !l.startsWith("VITE_GENLAYER_NETWORK="),
      )
      .join("\n")
      .trim()
  : "";
writeFileSync(
  envLocal,
  `${existing ? existing + "\n" : ""}VITE_CONTRACT_ADDRESS=${contractAddress}\n` +
    `VITE_GENLAYER_NETWORK=${NETWORK}\n`,
);

console.log("Wrote deployment.json and web/.env.local");
console.log("Done.");
