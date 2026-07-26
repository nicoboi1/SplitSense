import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAccount, useSwitchChain } from "wagmi";
import { CHAIN_ID } from "../config";
import { pollTxStatus } from "../lib/genlayer";
import type { WalletCtx } from "../lib/contract";
import { TERMINAL_BAD, type TxStatus } from "../lib/types";

export type TxPhase =
  | { kind: "idle" }
  | { kind: "signing" }
  | { kind: "tracking"; hash: string; status: TxStatus }
  | { kind: "success"; hash: string; status: TxStatus }
  | { kind: "failed"; hash?: string; status?: TxStatus; message: string };

/**
 * One write-transaction lifecycle: chain check -> wallet signature ->
 * gen_getTransactionStatus polling -> query invalidation.
 * GenLayer executes per-contract transactions in a serial queue, so
 * consensus-heavy calls (adjudicate) legitimately take minutes.
 */
export function useTx() {
  const { address, chainId, connector } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<TxPhase>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setPhase({ kind: "idle" });
  }, []);

  const send = useCallback(
    async (
      fn: (w: WalletCtx) => Promise<string>,
      opts: { settleOn?: TxStatus[]; timeoutMs?: number } = {},
    ): Promise<{ ok: boolean; hash?: string; status?: TxStatus }> => {
      if (!address || !connector) {
        setPhase({ kind: "failed", message: "Connect a wallet first." });
        return { ok: false };
      }
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;
      try {
        if (chainId !== CHAIN_ID) {
          await switchChainAsync({ chainId: CHAIN_ID });
        }
        const provider = await connector.getProvider();
        setPhase({ kind: "signing" });
        const hash = await fn({ address, provider });
        setPhase({ kind: "tracking", hash, status: "PENDING" });
        const status = await pollTxStatus(hash, {
          onUpdate: (s) =>
            setPhase({ kind: "tracking", hash, status: s }),
          settleOn: opts.settleOn ?? ["ACCEPTED", "FINALIZED"],
          timeoutMs: opts.timeoutMs,
          signal: abort.signal,
        });
        await queryClient.invalidateQueries();
        if (TERMINAL_BAD.includes(status)) {
          setPhase({
            kind: "failed",
            hash,
            status,
            message:
              status === "UNDETERMINED"
                ? "Validators could not reach consensus. The room is unchanged — you can retry."
                : "The transaction timed out on the network. Check the explorer before retrying.",
          });
          return { ok: false, hash, status };
        }
        if (status === "ACCEPTED" || status === "FINALIZED") {
          setPhase({ kind: "success", hash, status });
          return { ok: true, hash, status };
        }
        setPhase({
          kind: "failed",
          hash,
          status,
          message:
            "Still processing after the polling window. Check the explorer — do not resubmit blindly.",
        });
        return { ok: false, hash, status };
      } catch (e) {
        const raw = e instanceof Error ? e.message : String(e);
        // Surface the contract's [EXPECTED] business-rule message if present.
        const match = raw.match(/\[EXPECTED\]\s*([^"\\]+)/);
        setPhase({
          kind: "failed",
          message: match
            ? match[1].trim()
            : raw.includes("User rejected")
              ? "Signature request was declined."
              : raw.slice(0, 200),
        });
        return { ok: false };
      }
    },
    [address, chainId, connector, switchChainAsync, queryClient],
  );

  return { phase, send, reset };
}
