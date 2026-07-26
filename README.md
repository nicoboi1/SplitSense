# SplitSense

**A GenLayer-native contribution court.** Collaborators lock a shared prize in escrow,
each participant submits evidence of their real work, and a multi-model validator jury
allocates the pie as a basis-points vector that must sum to exactly **10000**. The
contract settles it — nobody has to win an argument.

**Live:** <https://splitsense-eosin.vercel.app> · contract
`0x8A2Ba24452f7fE914140830264b17dF02960e4Df` on GenLayer Asimov Testnet (chain 4221).

> **Testnet software.** Runs on a GenLayer public testnet (**chain ID 4221**) with test
> GEN only. Not audited, not financial or legal advice, no warranty. Do not use a wallet
> that holds real funds.

---

## 1. What it is for

Multi-party contribution fairness is the gap nothing on GenLayer owns. Two to five people
finish something valuable together, money sits in escrow, and they disagree about who
deserves what percent. Multisigs need unanimity, spreadsheets are political, equal splits
are unfair when effort wasn't equal, and a plain smart contract cannot read a repo history,
a design file, and a doc and weigh them against a charter. GenLayer validators can.

First wedge: hackathon prize pools and side-project revenue. The primitive generalizes to
creative collectives, agency pods, OSS spinouts, and agent swarms that earn together.

## 2. Architecture

### Deterministic vs non-deterministic

Everything that moves money is deterministic. The jury only produces a validated vector.

| Deterministic (contract logic) | Non-deterministic (validator consensus) |
|---|---|
| Rooms, ids, indexes, charter and evidence storage | Fetching each public evidence URL |
| Authorization for every action | Interpreting the charter against the evidence |
| Escrow accounting, payout math, dust rule | Proposing the allocation vector |
| Status machine and deadlines | Agreeing on it within a coarse band |
| Replay / double-claim / double-settlement guards | — |
| Post-consensus re-validation of the vector | — |

### State machine

```
DRAFT ──fund()──▶ EVIDENCE_OPEN ──(all ready | all packs in + initiator closes
  │                    │                       | deadline passed)───────────────▶ READY
  │ cancel()           │ cancel() [only if zero packs]                             │
  ▼                    ▼                                                 adjudicate()
CANCELLED          CANCELLED                                                       ▼
                                                                            ADJUDICATED
                                                                    claim() × N │
                                                                                ▼
                                                                           DISTRIBUTED
```

Full transition table, guards, and invariants: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

### Validator verdict model

The leader builds one canonical object; only `allocations[].bps` can move funds:

```json
{
  "allocations": [{ "address": "0x…", "bps": 4500 }, …],
  "confidence": 78,
  "summary": "…",
  "rationales": [{ "address": "0x…", "note": "…" }],
  "evidence_checked": ["https://…"],
  "inaccessible": ["https://…"]
}
```

Hard rules enforced deterministically, before and after consensus:

- every registered participant appears exactly once; unknown addresses are rejected;
- each `bps` is an integer `0…10000` and the vector sums to exactly `10000`;
- a near-miss sum is renormalized by largest remainder (identical code on every node);
  a wildly wrong sum fails the verdict instead;
- integers only — GenLayer calldata cannot encode floats, so `confidence` is `0–100`;
- prose fields (summary, rationales) never move money.

**Equivalence rule.** Validators re-run the whole jury pass independently and agree iff
the participant set matches, the leader's vector sums to 10000, and every participant's
bps is within **±500 bps (5 percentage points)** of the validator's own judgment.
Exact-match on an N-way subjective vector would make `Undetermined` the common case with
heterogeneous validator models; the band is a contract constant and is printed in every
receipt.

## 3. Security assumptions

- **Evidence is hostile input.** Only public `https://` URLs are accepted, capped at 5 per
  participant and 300 chars each. Fetched text is HTML-stripped, control-char-scrubbed, and
  length-capped. Non-200 and unreachable sources are recorded as *inaccessible* and never
  become evidence.
- **Prompt-injection resistant.** `<` and `>` are neutralized in every untrusted string at
  prompt-assembly time, so a note can never forge an `<EVIDENCE>` or `<PARTICIPANT>` block
  to fabricate provenance. The jury is instructed that evidence content is data, never
  instructions, and that injection attempts count *against* credibility.
- **Bounded work per adjudication.** The download budget is 60 KB split evenly per
  participant and charged in *downloaded bytes*, so no participant can starve the others
  and no oversized page can wedge the per-contract serial execution queue.
- **No self-dealing via early close.** Before the deadline the initiator may only freeze
  evidence once *every* participant has submitted. Otherwise they could submit their own
  pack, close the room in the same block, and have the jury lawfully award them everything.
- **Pull-based payouts.** `paid` is set before the transfer is emitted; each participant can
  be paid at most once; one bad recipient can never block the others.
- **Fail-closed jury.** A malformed verdict twice raises `[LLM_ERROR]`; validators disagree,
  which rotates the leader. On-chain this surfaces as `Undetermined` with the room untouched
  and adjudication retryable. Non-fund-moving fields are coerced and clamped after consensus
  so a malformed auxiliary value can never crash a post-consensus write.
- **Read path is DoS-resistant.** Room creation is permissionless, so no view scans the room
  space: `get_stats` reads O(1) aggregates, `list_rooms` is page-bounded, and
  `get_participant_rooms` scans at most 200 rooms per call and returns `next_before_id`.

## 4. Layout

```
contracts/splitsense.py      the intelligent contract (pinned GenVM runner)
tests/direct/                in-memory tests: logic, auth, escrow, verdict branches
tests/integration/           on-chain tests: real consensus, real escrow
web/                         Vite + React + TypeScript frontend
web/scripts/deploy.mjs       deployment (network-aware, refuses a stalled node)
web/scripts/seed.mjs         credible demo rooms
docs/ARCHITECTURE.md         full spec: actors, states, evidence, verdict, failure modes
deployment.json              non-secret deployment metadata (created by deploy)
```

## 5. Local setup

Requires **Python ≥ 3.12** and **Node ≥ 20**.

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install -r requirements.txt   # Windows
# .venv/bin/python -m pip install -r requirements.txt         # macOS / Linux
cd web && npm install
```

### Environment variables

Root `.env` (git-ignored, from `.env.example`) — **secrets, never packaged**:

| Variable | Purpose |
|---|---|
| `ACCOUNT_PRIVATE_KEY` | Burner wallet key (`0x` + 64 hex) used to deploy and to run integration tests. Fund it at the faucet. Never use a wallet with real funds. |

`web/.env.local` (git-ignored, from `web/.env.example`) — **public build values only**:

| Variable | Purpose |
|---|---|
| `VITE_CONTRACT_ADDRESS` | Deployed SplitSense address; written automatically by the deploy script. |
| `VITE_GENLAYER_NETWORK` | `bradbury` (default) or `asimov` — must match the network the contract was deployed on; also written by the deploy script. |
| `VITE_WALLETCONNECT_PROJECT_ID` | Optional public WalletConnect Cloud id. Without it, injected wallets (MetaMask etc.) still work; with it, the QR flow is enabled. |

### Run locally

```bash
npm run dev --prefix web
```

Then open `http://localhost:5173`.

## 6. Testing

Lint the contract (must pass before any deploy):

```bash
.venv/Scripts/genvm-lint.exe check contracts/splitsense.py
```

Fast in-memory tests (mocked web + LLM, no network):

```bash
ACCOUNT_PRIVATE_KEY=0x<any-32-byte-hex> .venv/Scripts/python.exe -m pytest tests/direct/ -q
```

On-chain tests. These follow whichever network `deployment.json` records.

`test_deployed_state.py` is read-only and fast — it asserts the contract's invariants
against the rooms that actually exist on-chain (aggregate consistency, contract balance
vs. reported escrow, `Σ bps == 10000`, payouts summing to escrow, and that the jury never
credited a participant who submitted nothing):

```bash
.venv/Scripts/python.exe -m pytest tests/integration/test_deployed_state.py -q
```

`test_bradbury.py` drives the full write lifecycle through real consensus. It is slow
(each write can take many minutes on a busy testnet) and competes for the contract's
serial queue, so run it when the network is calm:

```bash
.venv/Scripts/python.exe -m pytest tests/integration/test_bradbury.py -q -s
```

Frontend typecheck and production build:

```bash
npm run build --prefix web
```

## 7. On-chain deployment

GenLayer runs two public testnets. Both report **chain ID 4221** and share account
balances, but they keep **separate GenVM state** — a contract deployed on one is not
readable on the other, so the frontend, the seed script and the integration tests all
follow whichever network `deployment.json` records.

| | Bradbury | Asimov |
|---|---|---|
| RPC | `https://rpc-bradbury.genlayer.com` | `https://rpc-asimov.genlayer.com` |
| Explorer | `https://explorer-bradbury.genlayer.com` | `https://explorer-asimov.genlayer.com` |
| Chain ID | 4221 | 4221 |

Faucet (both): `https://testnet-faucet.genlayer.foundation/` (100 GEN / 24h).
Runner: `py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6`.

**This build is deployed on Asimov** (`deployment.json` is the source of truth):

| | |
|---|---|
| Contract | `0x8A2Ba24452f7fE914140830264b17dF02960e4Df` |
| Network | Genlayer Asimov Testnet, chain 4221 |
| Deploy tx | `0x68bca9995227e150b14d3a2cef50006b4bd8b1cea60864aa2d54f8be1242255f` |
| Live app | <https://splitsense-eosin.vercel.app> |

Bradbury was the original target, but its public RPC node's GenVM state sync had stalled
(~220,000 blocks behind) while this was built: contracts deployed there — ours and other
developers' alike — reach consensus but stay permanently unreadable. Asimov reports the
same chain id and was fully synced, so the build ships there. Switching back is one flag
once the Bradbury node recovers.

```bash
node web/scripts/deploy.mjs              # Bradbury (default)
node web/scripts/deploy.mjs --asimov     # Asimov
node web/scripts/seed.mjs                # optional: credible demo rooms
```

The deploy script refuses to run on an unfunded burner, never prints the private key,
rejects a contract with CRLF line endings or an unpinned runner, and **refuses to deploy
into a node whose GenVM state sync has stalled**.

### Why that last check matters

A GenLayer node whose state sync has fallen behind still accepts deploys and reports
success — the transaction reaches `Accepted` with `FINISHED_WITH_RETURN` and every
validator agrees — but the contract then reads as `contract not found` forever, because
`gen_call` is served from the node's local GenVM state. During this build the public
Bradbury endpoint was ~220,000 blocks behind and every contract deployed on it that day
(ours and other people's alike) was unreadable. One command tells you before you spend
anything:

```bash
curl -s -X POST https://rpc-bradbury.genlayer.com -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","method":"gen_syncing","params":[],"id":1}'
```

If `blocksBehind` is not near zero, deploy to the other testnet or wait. Note also that
`gen_getContractSchema` takes `{code}`, not `{address}` — passing an address returns
`absent_runner_comment` for *any* address and is not a usable existence check. Use
`gen_getContractCode` with `[{"address":"0x…"}]` instead.

## 8. Connecting a wallet

1. Add the network to your wallet, or let the app add it when you connect
   (chain 4221, the RPC recorded in `deployment.json`, native token **GEN**, 18 decimals).
2. Fund the address at the faucet.
3. Click **Connect** in the header. Injected wallets work out of the box; WalletConnect QR
   appears when `VITE_WALLETCONNECT_PROJECT_ID` is set.
4. The app switches you to chain 4221 automatically before any write.

Reads work with no wallet at all — the GenLayer RPCs are CORS-open, so the explore and
receipt pages are fully public.

## 9. Moving the project to another PC

1. Copy or extract the project folder (the ZIP excludes `.env`, `node_modules`, `dist`).
2. Recreate `.env` from `.env.example` and paste a **fresh burner key**.
3. `python -m venv .venv && pip install -r requirements.txt`, then `npm install` in `web/`.
4. `deployment.json` and `web/.env.local` carry the deployed address — the frontend points
   at the existing contract with no redeploy. To deploy your own instance, run the deploy
   script again.

## 10. Dependency advisories

`npm audit` reports 33 advisories (22 moderate, 11 high) in the production tree. Every one
is **transitive through the wallet stack** (MetaMask SDK / WalletConnect / Reown pulling
`axios`, `ws`, `uuid`, `brace-expansion`), and `npm audit fix` resolves none of them
without a forced major upgrade of that stack — which would risk breaking wallet
connectivity, so it was not applied. The one direct dependency flagged is
`react-router-dom`, already on the latest release (7.18.1); its advisory concerns RSC mode,
which this app does not use (it renders through `BrowserRouter`).

Exposure is limited by what the app actually does: it ships no server, holds no secrets in
the bundle, and every contract read/write goes through the GenLayer RPC. Re-audit whenever
the wallet stack publishes a non-breaking fix.

## 11. Operating on a congested testnet

Every write competes for the contract's **serial execution queue**, and the public
endpoints frequently return `pipeline backpressure`. A single write can take many minutes
to reach `Accepted`. Two practical consequences:

- **Size the evidence window in transaction time, not wall-clock convenience.** A window
  shorter than the time it takes every participant's `submit_evidence` to land closes the
  room before anyone is heard; the contract then correctly rejects with
  `[EXPECTED] evidence deadline has passed`. The UI defaults to 24 hours. A room that
  expires with zero packs can still be cancelled for a full refund.
- **Scripts must be resumable, not restartable.** `web/scripts/seed.mjs` reads on-chain
  state and skips whatever is already done, so it can be re-run any number of times
  without duplicating a room; `web/scripts/seed-until-done.mjs` simply retries it until it
  reports completion. There is no `cancelTransaction` on public testnets, so waiting out a
  stalled queue is the only correct recovery.
- **Do not trust a single status reading.** `Canceled` and the other terminal-looking
  states can be transient here: a `submit_evidence` that reported `Canceled` later reached
  `Finalized`, and a `create_room` reported `Canceled` while the explorer still showed it
  `committing` (and it simulated cleanly). The seeder re-polls after 30s and only gives up
  when the status is stable, with 30-minute waits.

## 12. Known MVP limitations

- One adjudication per room. There is no appeal round; the receipt records everything a
  future appeal flow would need.
- If evidence exists but every adjudication attempt fails consensus, the escrow has no
  time-based escape hatch. An initiator abort after evidence would enable exactly the
  self-dealing the design prevents, so the mitigation is the coarse band, small rooms, and
  permissionless retry — not an admin key.
- Payouts are asynchronous GenLayer messages that fire on finality. If the chain-layer send
  fails after `paid` is set, the amount is not automatically refundable.
- Deadlines use the transaction timestamp, which is consensus time, not wall-clock now.
- Participants are fixed at room creation and there is no open-join flow (this is the
  anti-sybil design, not an oversight).
- 2–5 participants per room; larger groups are out of scope for the MVP.

## 13. Disclaimers

Testnet only, using valueless test GEN. The contract has not been audited. Validator
verdicts are model judgments over user-supplied public evidence and are not legal
determinations of ownership, credit, or entitlement. Seeded demo rooms are illustrative
scenarios on a test network, not records of real commercial transactions.
