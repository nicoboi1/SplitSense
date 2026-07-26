/**
 * GenLayer client plumbing.
 *
 * Reads: a wallet-less genlayer-js client over the CORS-open GenLayer RPC.
 * Writes: a genlayer-js client bridged to the connected wallet's EIP-1193
 * provider (RainbowKit/wagmi own connection + chain switching UX).
 * Tx status: raw JSON-RPC `gen_getTransactionStatus` polling.
 */

import { createClient, createAccount } from "genlayer-js";
import { testnetAsimov, testnetBradbury } from "genlayer-js/chains";
import { CONTRACT_ADDRESS, NETWORK, RPC_URL } from "../config";
import { TERMINAL_BAD, type TxStatus } from "./types";

const chain = NETWORK === "asimov" ? testnetAsimov : testnetBradbury;

let readerClient: ReturnType<typeof createClient> | null = null;

export function getReader() {
  if (!readerClient) {
    readerClient = createClient({
      chain,
      account: createAccount(),
    });
  }
  return readerClient;
}

export async function readContract<T = unknown>(
  functionName: string,
  args: unknown[] = [],
): Promise<T> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("Contract address is not configured yet");
  }
  const reader = getReader();
  return (await reader.readContract({
    address: CONTRACT_ADDRESS,
    functionName,
    args: args as never[],
  })) as T;
}

export function getWriteClient(
  accountAddress: `0x${string}`,
  provider: unknown,
) {
  return createClient({
    chain,
    account: accountAddress,
    provider,
  } as Parameters<typeof createClient>[0]);
}

export async function writeContract(
  accountAddress: `0x${string}`,
  provider: unknown,
  functionName: string,
  args: unknown[],
  valueWei = 0n,
): Promise<string> {
  if (!CONTRACT_ADDRESS) {
    throw new Error("Contract address is not configured yet");
  }
  const client = getWriteClient(accountAddress, provider);
  const hash = await client.writeContract({
    address: CONTRACT_ADDRESS,
    functionName,
    args: args as never[],
    value: valueWei,
  });
  return hash as unknown as string;
}

/** Poll gen_getTransactionStatus until a settled state or timeout. */
export async function pollTxStatus(
  txId: string,
  opts: {
    onUpdate?: (s: TxStatus) => void;
    timeoutMs?: number;
    settleOn?: TxStatus[];
    signal?: AbortSignal;
  } = {},
): Promise<TxStatus> {
  const {
    onUpdate,
    timeoutMs = 6 * 60_000,
    settleOn = ["ACCEPTED", "FINALIZED"],
    signal,
  } = opts;
  const start = Date.now();
  let last: TxStatus = "PENDING";
  while (Date.now() - start < timeoutMs) {
    if (signal?.aborted) return last;
    try {
      const res = await fetch(RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "gen_getTransactionStatus",
          params: [{ txId }],
        }),
      });
      const data = await res.json();
      const raw = String(data?.result ?? "UNKNOWN").toUpperCase();
      const status = raw.replace(/\s+/g, "_") as TxStatus;
      if (status !== last) {
        last = status;
        onUpdate?.(status);
      }
      if (settleOn.includes(status) || TERMINAL_BAD.includes(status)) {
        return status;
      }
    } catch {
      // transient RPC error: keep polling
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  return last;
}
