import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base MUST be absolute ("/"): this is a single-page app with nested routes,
// and a relative base makes /rooms/1 request /rooms/assets/index-*.js, which
// 404s so the app never boots on any deep link.
// `global: globalThis` is required by transitive web3 deps (WalletConnect et al).
export default defineConfig({
  base: "/",
  plugins: [react()],
  define: {
    global: "globalThis",
  },
  build: {
    target: "es2020",
    chunkSizeWarningLimit: 1600,
  },
});
