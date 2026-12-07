import "./polyfill";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import "./index.css";
import { App } from "./App";
import { RPC } from "./lib/chain";

// Phantom, Solflare, Backpack and other Wallet Standard wallets announce
// themselves; no adapter list needed.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConnectionProvider endpoint={RPC}>
      <WalletProvider wallets={[]} autoConnect>
        <App />
      </WalletProvider>
    </ConnectionProvider>
  </StrictMode>,
);
