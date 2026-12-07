// Every write the console makes: build the program instruction, simulate it
// (a refusal shows the program's own error and costs nothing), then hand it
// to the wallet to sign and send, and wait for confirmation.

import { Buffer } from "buffer";
import * as anchor from "@anchor-lang/core";
import {
  Connection,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type TransactionInstruction,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import idl from "./peak-idl.json";

const { AnchorProvider, Program, BN } = anchor;

export const RPC = import.meta.env.VITE_SOLANA_RPC ?? "https://api.devnet.solana.com";
export const connection = new Connection(RPC, "confirmed");
export const PROGRAM_ID = new PublicKey((idl as { address: string }).address);

const readOnlyWallet = {
  publicKey: PublicKey.default,
  signTransaction: async <T,>(t: T) => t,
  signAllTransactions: async <T,>(t: T[]) => t,
};
const program = new Program(idl as anchor.Idl, new AnchorProvider(connection, readOnlyWallet, { commitment: "confirmed" }));

const pda = (...seeds: Buffer[]) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
export const configPda = () => pda(Buffer.from("config"));
export const vaultPda = () => pda(Buffer.from("vault"));
export const lpMintPda = () => pda(Buffer.from("lp"));
export const marketPda = (appId: number) => pda(Buffer.from("market"), u32(appId));
export const positionPda = (market: PublicKey, owner: PublicKey, id: bigint) =>
  pda(Buffer.from("position"), market.toBuffer(), owner.toBuffer(), u64(id));

export interface WalletLike {
  publicKey: PublicKey;
  sendTransaction: (tx: VersionedTransaction, connection: Connection) => Promise<string>;
}

export class ProgramRefused extends Error {
  code: string | null;
  constructor(message: string, code: string | null) {
    super(message);
    this.code = code;
  }
}

/** "Error Code: WaitForNextHour. ... Error Message: Orders fill at ..." → a readable refusal. */
export function refusalFrom(logs: string[] | null | undefined, err: unknown): ProgramRefused {
  const line = logs?.find((l) => l.includes("Error Code:"));
  if (line) {
    const code = line.match(/Error Code: (\w+)/)?.[1] ?? null;
    const msg = line.match(/Error Message: (.*)$/)?.[1] ?? line;
    return new ProgramRefused(msg.replace(/\.$/, ""), code);
  }
  const insufficient = logs?.find((l) => /insufficient (funds|lamports)/i.test(l));
  if (insufficient) return new ProgramRefused("Not enough balance for this", "InsufficientFunds");
  return new ProgramRefused(typeof err === "string" ? err : JSON.stringify(err), null);
}

async function send(wallet: WalletLike, ixs: TransactionInstruction[]): Promise<string> {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  const msg = new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: blockhash, instructions: ixs }).compileToV0Message();
  const tx = new VersionedTransaction(msg);
  const sim = await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true });
  if (sim.value.err) throw refusalFrom(sim.value.logs, sim.value.err);
  const sig = await wallet.sendTransaction(tx, connection);
  const res = await connection.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new ProgramRefused(`Transaction failed: ${JSON.stringify(res.value.err)}`, null);
  return sig;
}

const ata = (mint: PublicKey, owner: PublicKey) => getAssociatedTokenAddressSync(mint, owner, true);

/** A fresh position id: unix milliseconds keep one owner's ids unique and ordered. */
export const newPositionId = () => BigInt(Date.now());

export async function openPosition(wallet: WalletLike, mint: PublicKey, appId: number, side: "long" | "short", collateralBase: bigint, leverageBps: number, id = newPositionId()) {
  const market = marketPda(appId);
  const ix = await program.methods
    .openPosition(new BN(id.toString()), side === "long" ? { long: {} } : { short: {} }, new BN(collateralBase.toString()), new BN(leverageBps))
    .accountsPartial({
      owner: wallet.publicKey, config: configPda(), market, position: positionPda(market, wallet.publicKey, id),
      vault: vaultPda(), ownerToken: ata(mint, wallet.publicKey), tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .instruction();
  return { sig: await send(wallet, [ix]), id };
}

export async function closePosition(wallet: WalletLike, appId: number, id: bigint) {
  const market = marketPda(appId);
  const ix = await program.methods
    .closePosition()
    .accountsPartial({ owner: wallet.publicKey, market, position: positionPda(market, wallet.publicKey, id) })
    .instruction();
  return send(wallet, [ix]);
}

export async function cancelOrder(wallet: WalletLike, mint: PublicKey, appId: number, id: bigint) {
  const market = marketPda(appId);
  const ix = await program.methods
    .cancelOrder()
    .accountsPartial({
      owner: wallet.publicKey, config: configPda(), market, position: positionPda(market, wallet.publicKey, id),
      vault: vaultPda(), ownerToken: ata(mint, wallet.publicKey), tokenProgram: TOKEN_PROGRAM_ID,
    })
    .instruction();
  return send(wallet, [ix]);
}

async function liquidityIx(kind: "deposit" | "withdraw", wallet: WalletLike, mint: PublicKey, amountBase: bigint, marketAppIds: number[]) {
  const accounts = {
    owner: wallet.publicKey, config: configPda(), vault: vaultPda(), lpMint: lpMintPda(),
    ownerToken: ata(mint, wallet.publicKey), ownerLp: ata(lpMintPda(), wallet.publicKey), tokenProgram: TOKEN_PROGRAM_ID,
  };
  const remaining = marketAppIds.map((a) => ({ pubkey: marketPda(a), isSigner: false, isWritable: false }));
  const m = kind === "deposit" ? program.methods.depositLiquidity(new BN(amountBase.toString())) : program.methods.withdrawLiquidity(new BN(amountBase.toString()));
  return m.accountsPartial(accounts).remainingAccounts(remaining).instruction();
}

export async function depositLiquidity(wallet: WalletLike, mint: PublicKey, amountBase: bigint, marketAppIds: number[]) {
  const createLp = createAssociatedTokenAccountIdempotentInstruction(wallet.publicKey, ata(lpMintPda(), wallet.publicKey), wallet.publicKey, lpMintPda());
  return send(wallet, [createLp, await liquidityIx("deposit", wallet, mint, amountBase, marketAppIds)]);
}

export async function withdrawLiquidity(wallet: WalletLike, mint: PublicKey, sharesBase: bigint, marketAppIds: number[]) {
  return send(wallet, [await liquidityIx("withdraw", wallet, mint, sharesBase, marketAppIds)]);
}

/** Token balance in base units, 0n when the account does not exist yet. */
export async function tokenBalance(mint: PublicKey, owner: PublicKey): Promise<bigint> {
  try {
    const b = await connection.getTokenAccountBalance(ata(mint, owner));
    return BigInt(b.value.amount);
  } catch {
    return 0n;
  }
}
