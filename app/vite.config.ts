import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

// Served from the landing at /app/. In dev, /api and the landing's fonts are
// proxied: PEAK_API_ORIGIN is the read API, PEAK_FAUCET_ORIGIN the faucet.
const api = process.env.PEAK_API_ORIGIN;
const faucet = process.env.PEAK_FAUCET_ORIGIN;

export default defineConfig({
  base: "/app/",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  define: { "process.env": {} },
  server: {
    proxy: {
      ...(faucet ? { "/api/faucet": { target: faucet, changeOrigin: true } } : {}),
      ...(api ? { "/api": { target: api, changeOrigin: true } } : {}),
    },
  },
  build: { outDir: "dist", emptyOutDir: true, chunkSizeWarningLimit: 1500 },
});
