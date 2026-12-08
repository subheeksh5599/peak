// Talks to the PEAK program: PDAs, reads, and the instructions the keeper
// and operators send. Everything is read from or written to the chain; no
// state is kept here.

import fs from 'node:fs';
import { readFileSync } from 'node:fs';
import anchor from '@anchor-lang/core';
import { Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js';
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from '@solana/spl-token';

const { AnchorProvider, Program, Wallet, BN } = anchor;
export { BN };

export const IDL = JSON.parse(readFileSync(new URL('../idl/peak.json', import.meta.url)));
export const PROGRAM_ID = new PublicKey(IDL.address);

export function loadKeypair(path) {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(path, 'utf8'))));
}

export function connect(rpcUrl, payer) {
  const connection = new Connection(rpcUrl, 'confirmed');
  const provider = new AnchorProvider(connection, new Wallet(payer), { commitment: 'confirmed' });
  return { connection, provider, program: new Program(IDL, provider) };
}

const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, PROGRAM_ID)[0];
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };

export const configPda = () => pda(Buffer.from('config'));
export const vaultPda = () => pda(Buffer.from('vault'));
export const lpMintPda = () => pda(Buffer.from('lp'));
export const marketPda = (appId) => pda(Buffer.from('market'), u32(appId));
export const guardPda = (appId) => pda(Buffer.from('guard'), u32(appId));
export const positionPda = (market, owner, id) => pda(Buffer.from('position'), market.toBuffer(), owner.toBuffer(), u64(id));

export const HOUR_SECS = 3600;
export const clockHour = (unixSecs) => Math.floor(unixSecs / HOUR_SECS);

export async function readConfig(program) {
  return program.account.config.fetchNullable(configPda());
}

/** Every listed market, with its address. */
export async function readMarkets(program) {
  const all = await program.account.market.all();
  return all.map((a) => ({ address: a.publicKey, ...a.account })).sort((a, b) => a.appId - b.appId);
}

export async function readPositions(program) {
  const all = await program.account.position.all();
  return all.map((a) => ({ address: a.publicKey, ...a.account }));
}

export const statusName = (s) => Object.keys(s)[0];
export const sideName = (s) => Object.keys(s)[0];

/** One keeper's vote for one clock hour. */
export async function vote(program, keeper, appId, hour, players) {
  return program.methods
    .postSample(new BN(hour), new BN(players))
    .accountsPartial({ keeper: keeper.publicKey, config: configPda(), market: marketPda(appId) })
    .signers([keeper])
    .rpc();
}

/** Every market's event guard, keyed by app id. */
export async function readGuards(program) {
  const all = await program.account.guard.all();
  return new Map(all.map((a) => [a.account.appId, { address: a.publicKey, ...a.account }]));
}

/** Creates a listed market's event guard (anyone may pay for it). */
export async function initGuard(program, payer, appId) {
  return program.methods
    .initGuard()
    .accountsPartial({ payer: payer.publicKey, market: marketPda(appId), guard: guardPda(appId) })
    .signers([payer])
    .rpc();
}

/** One keeper's vote to pause new positions on a market until a clock hour (0 withdraws). */
export async function postEvent(program, keeper, appId, untilHour) {
  return program.methods
    .postEvent(new BN(untilHour))
    .accountsPartial({ keeper: keeper.publicKey, config: configPda(), guard: guardPda(appId) })
    .signers([keeper])
    .rpc();
}

export async function fill(program, cranker, position, appId) {
  return program.methods
    .fillPosition()
    .accountsPartial({ cranker: cranker.publicKey, config: configPda(), market: position.market, guard: guardPda(appId), position: position.address })
    .signers([cranker])
    .rpc();
}

export async function settle(program, cranker, position, mint) {
  return program.methods
    .settlePosition()
    .accountsPartial({
      cranker: cranker.publicKey,
      owner: position.owner,
      config: configPda(),
      market: position.market,
      position: position.address,
      vault: vaultPda(),
      ownerToken: getAssociatedTokenAddressSync(mint, position.owner, true),
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .signers([cranker])
    .rpc();
}

/** Builds the liquidate call; the caller simulates it first and sends only if the program agrees. */
export function liquidateCall(program, liquidator, position, mint, liquidatorToken) {
  return program.methods
    .liquidate()
    .accountsPartial({
      liquidator: liquidator.publicKey,
      owner: position.owner,
      config: configPda(),
      market: position.market,
      position: position.address,
      vault: vaultPda(),
      ownerToken: getAssociatedTokenAddressSync(mint, position.owner, true),
      liquidatorToken,
      tokenProgram: TOKEN_PROGRAM_ID,
    })
    .signers([liquidator]);
}

export { SystemProgram, TOKEN_PROGRAM_ID, PublicKey, Keypair };
