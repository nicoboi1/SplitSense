// SplitSense runtime configuration — public values only. Secrets never live here.

/**
 * GenLayer testnet selection. Both public testnets report chain id 4221 but
 * keep separate GenVM state, so the contract address and the RPC must always
 * agree. The deploy script writes VITE_GENLAYER_NETWORK alongside the address.
 */
export type NetworkKey = "bradbury" | "asimov";

export const NETWORK: NetworkKey =
  (import.meta.env.VITE_GENLAYER_NETWORK as NetworkKey) === "asimov"
    ? "asimov"
    : "bradbury";

const NETWORKS = {
  bradbury: {
    label: "Bradbury Testnet",
    rpc: "https://rpc-bradbury.genlayer.com",
    explorer: "https://explorer-bradbury.genlayer.com",
  },
  asimov: {
    label: "Asimov Testnet",
    rpc: "https://rpc-asimov.genlayer.com",
    explorer: "https://explorer-asimov.genlayer.com",
  },
} as const;

export const CHAIN_ID = 4221;
export const NETWORK_LABEL = NETWORKS[NETWORK].label;
export const RPC_URL = NETWORKS[NETWORK].rpc;
export const EXPLORER_URL = NETWORKS[NETWORK].explorer;
export const FAUCET_URL = "https://testnet-faucet.genlayer.foundation/";

/** Deployed SplitSense contract address (set after deployment). */
export const CONTRACT_ADDRESS = (import.meta.env.VITE_CONTRACT_ADDRESS ??
  "") as `0x${string}`;

/** Optional public WalletConnect Cloud project id — enables the QR flow. */
export const WALLETCONNECT_PROJECT_ID: string =
  import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "";

export const TOTAL_BPS = 10_000;
export const MIN_ESCROW_GEN = 0.01;
export const MIN_WINDOW_SECS = 600;
export const MAX_WINDOW_SECS = 30 * 86400;
export const MAX_PARTICIPANTS = 5;
export const MIN_PARTICIPANTS = 2;
export const MAX_URLS = 5;

export const explorerTx = (hash: string) => `${EXPLORER_URL}/tx/${hash}`;
export const explorerAddress = (addr: string) =>
  `${EXPLORER_URL}/address/${addr}`;
