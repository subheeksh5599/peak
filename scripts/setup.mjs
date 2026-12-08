// One-time, idempotent setup of PEAK on a cluster (devnet). Safe to re-run:
// every step checks the chain first and skips what already exists.
//
//   1. a test USDC mint (admin is the mint authority; devnet only)
//   2. init_config with deploy/params.<cluster>.json and the three keeper keys
//   3. lists up to PEAK_SETUP_MARKETS games from Steam's live top-100 chart
//      that pass the listing rule right now (keeper/src/index.mjs `listable`)
//   4. funds each keeper with PEAK_KEEPER_SOL for fees
//   5. mints PEAK_SEED_LIQUIDITY test USDC to the admin and deposits it as the
//      first liquidity
//   6. hands the test mint's authority to the faucet key (PEAK_FAUCET_KEY), so
//      the server that hands out test USDC never holds the admin key, and
//      tops the faucet up to PEAK_FAUCET_FUND_SOL
// Writes what it did to deploy/<cluster>.json.
//
// Env: SOLANA_RPC_URL, PEAK_CLUSTER, PEAK_ADMIN_KEY, PEAK_KEEPER_KEYS,
// PEAK_SETUP_MARKETS, PEAK_KEEPER_SOL, PEAK_SEED_LIQUIDITY,
// PEAK_MIN_PLAYERS, PEAK_MIN_PLAYERS_FREE, PEAK_FAUCET_KEY, PEAK_FAUCET_FUND_SOL.

import fs from 'node:fs';
import { LAMPORTS_PER_SOL, SystemProgram, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { createMint, getOrCreateAssociatedTokenAccount, mintTo, getMint, setAuthority, AuthorityType, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import {
  connect, loadKeypair, readConfig, readMarkets, readGuards, initGuard, configPda, vaultPda, lpMintPda, marketPda, BN, PublicKey,
} from '../keeper/src/chain.mjs';
import { topChart, storeFacts } from '../keeper/src/steam.mjs';
import { listable } from '../keeper/src/index.mjs';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k} (see .env.example)`);
  return v;
};
const CLUSTER = need('PEAK_CLUSTER');
const admin = loadKeypair(need('PEAK_ADMIN_KEY'));
const keepers = need('PEAK_KEEPER_KEYS').split(',').map((p) => loadKeypair(p.trim()));
const { connection, program } = connect(need('SOLANA_RPC_URL'), admin);
const paramsFile = new URL(`../deploy/params.${CLUSTER}.json`, import.meta.url);
const outFile = new URL(`../deploy/${CLUSTER}.json`, import.meta.url);
const out = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, 'utf8')) : {};
const save = () => fs.writeFileSync(outFile, JSON.stringify(out, null, 2) + '\n');
const step = (s, d = {}) => console.log(JSON.stringify({ step: s, ...d }));

out.cluster = CLUSTER;
out.programId = program.programId.toBase58();
out.admin = admin.publicKey.toBase58();
out.keepers = keepers.map((k) => k.publicKey.toBase58());

// 1. collateral mint
let config = await readConfig(program);
let mint;
if (config) {
  mint = config.collateralMint;
  step('mint', { existing: mint.toBase58() });
} else {
  mint = await createMint(connection, admin, admin.publicKey, null, 6);
  step('mint', { created: mint.toBase58() });
}
out.collateralMint = mint.toBase58();
save();

// 2. config
if (!config) {
  const raw = JSON.parse(fs.readFileSync(paramsFile, 'utf8'));
  const keys = Array.from({ length: 5 }, (_, i) => keepers[i]?.publicKey ?? PublicKey.default);
  const p = {
    keepers: keys,
    keeperCount: keepers.length,
    quorum: raw.quorum,
    voteToleranceBps: new BN(raw.vote_tolerance_bps),
    maxLeverageBps: new BN(raw.max_leverage_bps),
    maintenanceBps: new BN(raw.maintenance_bps),
    openFeeBps: new BN(raw.open_fee_bps),
    liquidationFeeBps: new BN(raw.liquidation_fee_bps),
    maxProfitBps: new BN(raw.max_profit_bps),
    maxJumpBps: new BN(raw.max_jump_bps),
    fundingBpsPerDay: new BN(raw.funding_bps_per_day),
    skewScale: new BN(raw.skew_scale_usdc).mul(new BN(1_000_000)),
    maxPremiumBps: new BN(raw.max_premium_bps),
    trendHours: raw.trend_hours,
    maxTrendBps: new BN(raw.max_trend_bps),
    driftHours: new BN(raw.drift_hours),
    oiPerPlayer: new BN(raw.oi_per_player_micro_usdc),
    minSamples: raw.min_samples,
    maxStalenessSecs: new BN(raw.max_staleness_secs),
  };
  const tx = await program.methods
    .initConfig(p)
    .accountsPartial({
      admin: admin.publicKey, config: configPda(), collateralMint: mint, vault: vaultPda(), lpMint: lpMintPda(),
      tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
    })
    .rpc();
  out.initTx = tx;
  step('init_config', { tx });
  config = await readConfig(program);
} else {
  step('init_config', { existing: configPda().toBase58() });
}
save();

// 3. markets: live chart, listing rule
const listed = new Set((await readMarkets(program)).map((m) => m.appId));
const want = Number(need('PEAK_SETUP_MARKETS'));
const rule = { minPlayers: Number(need('PEAK_MIN_PLAYERS')), minPlayersFree: Number(need('PEAK_MIN_PLAYERS_FREE')) };
out.markets = out.markets ?? [];
if (listed.size < want) {
  const chart = await topChart();
  for (const row of chart.ranks) {
    if (listed.size >= want) break;
    if (listed.has(row.appId)) continue;
    const facts = await storeFacts(row.appId).catch(() => null);
    if (!facts) continue;
    const verdict = listable(facts, row.players, rule);
    if (!verdict.ok) {
      step('refused', { appId: row.appId, name: facts.name, players: row.players, free: facts.isFree, reason: verdict.reason });
      continue;
    }
    const tx = await program.methods
      .listMarket(row.appId)
      .accountsPartial({ admin: admin.publicKey, config: configPda(), market: marketPda(row.appId), systemProgram: SystemProgram.programId })
      .rpc();
    listed.add(row.appId);
    out.markets.push({ appId: row.appId, name: facts.name, free: facts.isFree, playersAtListing: row.players, market: marketPda(row.appId).toBase58(), tx });
    step('listed', { appId: row.appId, name: facts.name, players: row.players, tx });
    save();
  }
}

// 3b. every listed market gets its event guard (keepers vote pauses into it)
{
  const guards = await readGuards(program);
  for (const m of await readMarkets(program)) {
    if (guards.has(m.appId)) continue;
    const tx = await initGuard(program, admin, m.appId);
    step('guard', { appId: m.appId, tx });
  }
}

// 4. keeper fees
const keeperSol = Number(need('PEAK_KEEPER_SOL'));
for (const k of keepers) {
  const bal = await connection.getBalance(k.publicKey);
  if (bal >= keeperSol * LAMPORTS_PER_SOL / 2) { step('keeper-funded', { keeper: k.publicKey.toBase58(), sol: bal / LAMPORTS_PER_SOL }); continue; }
  const tx = await sendAndConfirmTransaction(connection, new Transaction().add(SystemProgram.transfer({
    fromPubkey: admin.publicKey, toPubkey: k.publicKey, lamports: Math.round(keeperSol * LAMPORTS_PER_SOL),
  })), [admin]);
  step('keeper-funded', { keeper: k.publicKey.toBase58(), sol: keeperSol, tx });
}

// 5. seed liquidity
const seed = Number(need('PEAK_SEED_LIQUIDITY'));
const lpSupply = (await connection.getTokenSupply(lpMintPda())).value.uiAmount;
if (!lpSupply) {
  const adminUsdc = await getOrCreateAssociatedTokenAccount(connection, admin, mint, admin.publicKey);
  const adminLp = await getOrCreateAssociatedTokenAccount(connection, admin, lpMintPda(), admin.publicKey);
  await mintTo(connection, admin, mint, adminUsdc.address, admin, BigInt(seed) * 1_000_000n);
  const markets = await readMarkets(program);
  const tx = await program.methods
    .depositLiquidity(new BN(seed).mul(new BN(1_000_000)))
    .accountsPartial({
      owner: admin.publicKey, config: configPda(), vault: vaultPda(), lpMint: lpMintPda(),
      ownerToken: adminUsdc.address, ownerLp: adminLp.address, tokenProgram: TOKEN_PROGRAM_ID,
    })
    .remainingAccounts(markets.map((m) => ({ pubkey: m.address, isSigner: false, isWritable: false })))
    .rpc();
  out.seedLiquidity = { usdc: seed, tx };
  step('seed-liquidity', { usdc: seed, tx });
} else {
  step('seed-liquidity', { existingLpSupply: lpSupply });
}
save();

// 6. faucet
const faucet = loadKeypair(need('PEAK_FAUCET_KEY'));
out.faucet = faucet.publicKey.toBase58();
const mintInfo = await getMint(connection, mint);
if (mintInfo.mintAuthority?.equals(admin.publicKey)) {
  const tx = await setAuthority(connection, admin, mint, admin, AuthorityType.MintTokens, faucet.publicKey);
  out.faucetAuthorityTx = tx;
  step('faucet-authority', { faucet: out.faucet, tx });
} else {
  step('faucet-authority', { existing: mintInfo.mintAuthority?.toBase58() ?? null });
}
const fundSol = Number(need('PEAK_FAUCET_FUND_SOL'));
const faucetBal = await connection.getBalance(faucet.publicKey);
if (faucetBal < fundSol * LAMPORTS_PER_SOL / 2) {
  const tx = await sendAndConfirmTransaction(connection, new Transaction().add(SystemProgram.transfer({
    fromPubkey: admin.publicKey, toPubkey: faucet.publicKey, lamports: Math.round(fundSol * LAMPORTS_PER_SOL - faucetBal),
  })), [admin]);
  step('faucet-funded', { sol: fundSol, tx });
} else {
  step('faucet-funded', { existingSol: faucetBal / LAMPORTS_PER_SOL });
}
save();
step('done', { file: `deploy/${CLUSTER}.json` });
