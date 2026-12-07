import { create } from "zustand";
import { PublicKey } from "@solana/web3.js";
import { connection, tokenBalance, lpMintPda } from "./chain";

// The connected wallet's balances, re-read after every transaction.
interface Balances {
  owner: string | null;
  sol: number | null;
  usdc: bigint | null;
  lp: bigint | null;
  read: (owner: PublicKey | null, mint: PublicKey | null) => Promise<void>;
}

export const useBalances = create<Balances>((set) => ({
  owner: null,
  sol: null,
  usdc: null,
  lp: null,
  async read(owner, mint) {
    if (!owner || !mint) return set({ owner: null, sol: null, usdc: null, lp: null });
    const [lamports, u, lp] = await Promise.all([
      connection.getBalance(owner),
      tokenBalance(mint, owner),
      tokenBalance(lpMintPda(), owner),
    ]);
    set({ owner: owner.toBase58(), sol: lamports / 1e9, usdc: u, lp });
  },
}));
