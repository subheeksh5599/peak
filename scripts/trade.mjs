// Trade PEAK from the command line: the same instructions the app will send.
//
//   node scripts/trade.mjs markets
//   node scripts/trade.mjs faucet <wallet> <usdc>            (faucet key: mints test USDC)
//   node scripts/trade.mjs open <appId> <long|short> <usdc> <leverage> [id]
//   node scripts/trade.mjs close <appId> <id>
//   node scripts/trade.mjs cancel <appId> <id>
//   node scripts/trade.mjs positions
//   node scripts/trade.mjs deposit <usdc>
//   node scripts/trade.mjs withdraw <lpShares>
//
// Env: SOLANA_RPC_URL, PEAK_TRADER_KEY (PEAK_FAUCET_KEY for faucet).
// Fills and settlements happen when the keeper cranks them after the next hour.

import { SystemProgram } from '@solana/web3.js';
import { getOrCreateAssociatedTokenAccount, mintTo, TOKEN_PROGRAM_ID } from '@solana/spl-token';
import {
  connect, loadKeypair, readConfig, readMarkets, readPositions, configPda, vaultPda, lpMintPda, marketPda, guardPda,
  positionPda, statusName, sideName, BN, PublicKey,
} from '../keeper/src/chain.mjs';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k}`);
  return v;
};
const [cmd, ...args] = process.argv.slice(2);
const USDC = 1_000_000;
const usdc = (x) => new BN(Math.round(Number(x) * USDC));
const fmt = (micro) => (Number(micro) / USDC).toFixed(6);
const signer = loadKeypair(need(cmd === 'faucet' ? 'PEAK_FAUCET_KEY' : 'PEAK_TRADER_KEY'));
const { connection, program } = connect(need('SOLANA_RPC_URL'), signer);
const config = await readConfig(program);
if (!config) throw new Error('PEAK is not set up on this cluster');
const mint = config.collateralMint;
const ata = (owner) => getOrCreateAssociatedTokenAccount(connection, signer, mint, owner);
const allMarkets = async () => (await readMarkets(program)).map((m) => ({ pubkey: m.address, isSigner: false, isWritable: false }));
const print = (o) => console.log(JSON.stringify(o, null, 2));

switch (cmd) {
  case 'markets': {
    const ms = await readMarkets(program);
    print(ms.map((m) => ({
      appId: m.appId, market: m.address.toBase58(), samples: m.count, lastHour: Number(m.lastHour),
      index: Number(m.index), target: Number(m.projected), held: Number(m.held),
      oiLong: fmt(m.oiLong), oiShort: fmt(m.oiShort), pending: fmt(m.pendingNotional),
      tradable: Number(m.index) > 0 && Number(m.held) === 0,
    })));
    break;
  }
  case 'faucet': {
    const [wallet, amount] = args;
    const to = await ata(new PublicKey(wallet));
    const tx = await mintTo(connection, signer, mint, to.address, signer, BigInt(Math.round(Number(amount) * USDC)));
    print({ minted: amount, to: to.address.toBase58(), tx });
    break;
  }
  case 'open': {
    const [appId, side, amount, lev, idArg] = args;
    const id = idArg ? Number(idArg) : Date.now() % 1e9;
    const own = await ata(signer.publicKey);
    const market = marketPda(Number(appId));
    const tx = await program.methods
      .openPosition(new BN(id), side === 'short' ? { short: {} } : { long: {} }, usdc(amount), new BN(Math.round(Number(lev) * 10_000)))
      .accountsPartial({
        owner: signer.publicKey, config: configPda(), market, guard: guardPda(Number(appId)), position: positionPda(market, signer.publicKey, id),
        vault: vaultPda(), ownerToken: own.address, tokenProgram: TOKEN_PROGRAM_ID, systemProgram: SystemProgram.programId,
      })
      .rpc();
    print({ placed: { appId: Number(appId), side, usdc: Number(amount), leverage: Number(lev), id }, tx, note: 'fills at the first price after this hour' });
    break;
  }
  case 'close': {
    const [appId, id] = args;
    const market = marketPda(Number(appId));
    const tx = await program.methods.closePosition()
      .accountsPartial({ owner: signer.publicKey, market, position: positionPda(market, signer.publicKey, Number(id)) })
      .rpc();
    print({ closing: { appId: Number(appId), id: Number(id) }, tx, note: 'settles at the first price after this hour' });
    break;
  }
  case 'cancel': {
    const [appId, id] = args;
    const market = marketPda(Number(appId));
    const own = await ata(signer.publicKey);
    const tx = await program.methods.cancelOrder()
      .accountsPartial({
        owner: signer.publicKey, config: configPda(), market, position: positionPda(market, signer.publicKey, Number(id)),
        vault: vaultPda(), ownerToken: own.address, tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();
    print({ cancelled: { appId: Number(appId), id: Number(id) }, tx });
    break;
  }
  case 'positions': {
    const ms = new Map((await readMarkets(program)).map((m) => [m.address.toBase58(), m]));
    const mine = (await readPositions(program)).filter((p) => p.owner.equals(signer.publicKey));
    print(mine.map((p) => ({
      appId: ms.get(p.market.toBase58())?.appId, id: Number(p.id), side: sideName(p.side), status: statusName(p.status),
      collateral: fmt(p.collateral), size: fmt(p.notional), entry: Number(p.entryPrice) / 1e6, afterHour: Number(p.afterHour),
    })));
    break;
  }
  case 'deposit': {
    const [amount] = args;
    const own = await ata(signer.publicKey);
    const lp = await getOrCreateAssociatedTokenAccount(connection, signer, lpMintPda(), signer.publicKey);
    const tx = await program.methods.depositLiquidity(usdc(amount))
      .accountsPartial({ owner: signer.publicKey, config: configPda(), vault: vaultPda(), lpMint: lpMintPda(), ownerToken: own.address, ownerLp: lp.address, tokenProgram: TOKEN_PROGRAM_ID })
      .remainingAccounts(await allMarkets())
      .rpc();
    print({ deposited: Number(amount), tx });
    break;
  }
  case 'withdraw': {
    const [shares] = args;
    const own = await ata(signer.publicKey);
    const lp = await getOrCreateAssociatedTokenAccount(connection, signer, lpMintPda(), signer.publicKey);
    const tx = await program.methods.withdrawLiquidity(usdc(shares))
      .accountsPartial({ owner: signer.publicKey, config: configPda(), vault: vaultPda(), lpMint: lpMintPda(), ownerToken: own.address, ownerLp: lp.address, tokenProgram: TOKEN_PROGRAM_ID })
      .remainingAccounts(await allMarkets())
      .rpc();
    print({ withdrewShares: Number(shares), tx });
    break;
  }
  default:
    console.log('commands: markets | faucet <wallet> <usdc> | open <appId> <long|short> <usdc> <lev> [id] | close <appId> <id> | cancel <appId> <id> | positions | deposit <usdc> | withdraw <shares>');
}
