import { http } from "wagmi";
import type { Chain } from "viem";
import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { createConfig } from "wagmi";
import {
  CHAIN_ID,
  EXPLORER_URL,
  NETWORK_LABEL,
  RPC_URL,
  WALLETCONNECT_PROJECT_ID,
} from "./config";

export const genlayerTestnet = {
  id: CHAIN_ID,
  name: `GenLayer ${NETWORK_LABEL}`,
  nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: {
    default: { name: "GenLayer Explorer", url: EXPLORER_URL },
  },
  testnet: true,
} as const satisfies Chain;

// Injected wallets always work; the WalletConnect QR flow lights up only when
// a public project id is supplied via VITE_WALLETCONNECT_PROJECT_ID.
const walletGroups = [
  {
    groupName: "Wallets",
    wallets: WALLETCONNECT_PROJECT_ID
      ? [injectedWallet, metaMaskWallet, walletConnectWallet]
      : [injectedWallet, metaMaskWallet],
  },
];

const connectors = connectorsForWallets(walletGroups, {
  appName: "SplitSense",
  projectId: WALLETCONNECT_PROJECT_ID || "00000000000000000000000000000000",
});

export const wagmiConfig = createConfig({
  chains: [genlayerTestnet],
  connectors,
  transports: {
    [genlayerTestnet.id]: http(RPC_URL),
  },
});
