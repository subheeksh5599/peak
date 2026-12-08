// The PEAK keeper: runs forever, one pass every PEAK_TICK_SECS.
//
// Each pass, for the current clock hour:
//   1. every keeper key votes its own source's count for every listed market
//      that still needs its vote (the program takes the median once 2 agree);
//   2. cranks every order whose hour has passed: fills, settlements;
//   3. simulates liquidation of every filled position and sends the ones the
//      program accepts;
//   4. once per closed hour, writes an audit line comparing the accepted
//   count with SteamCharts' independent record for that hour;
//   5. reads the Steam store for every listed game and, on a free weekend,
//      a deep discount or a switch to free-to-play, each keeper votes to
//      pause new positions on that market until a day after it ends
//      (events.mjs; the program needs a quorum, and never pauses exits).
// Keepers vote in voteOrder(hour): rotated hourly, so each source is in the
// deciding pair two hours in three (see sources.mjs).
// Every action is one JSON line in PEAK_LOG_FILE (and stdout).
//
// Env: SOLANA_RPC_URL, PEAK_KEEPER_KEYS (three keypair paths, comma separated,
// in keeper order), PEAK_TICK_SECS, PEAK_LOG_FILE, PEAK_EVENT_DISCOUNT_PCT,
// PEAK_DEPLOY_FILE (optional: which games were paid when listed).

import fs from 'node:fs';
import { currentPlayers, topChart, history, communityInGame, storeItems } from './steam.mjs';
import { eventPause, needsPauseVote, pausedUntil } from './events.mjs';
import { voteFor, voteOrder, needsVote, audit, auditedFromLog, SOURCES } from './sources.mjs';
import { recent } from './logfile.mjs';
import {
  connect, loadKeypair, readConfig, readMarkets, readPositions, readGuards, vote, fill, settle,
  liquidateCall, statusName, clockHour, postEvent, initGuard,
} from './chain.mjs';
import { getOrCreateAssociatedTokenAccount } from '@solana/spl-token';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`set ${k} (see .env.example)`);
  return v;
};
const RPC = need('SOLANA_RPC_URL');
const KEEPERS = need('PEAK_KEEPER_KEYS').split(',').map((p) => loadKeypair(p.trim()));
const TICK = Number(need('PEAK_TICK_SECS'));
const LOG = need('PEAK_LOG_FILE');
const MIN_DISCOUNT = Number(need('PEAK_EVENT_DISCOUNT_PCT'));
// Games listed as paid: if one turns free-to-play its count jumps on a known date.
const PAID_AT_LISTING = new Set(
  process.env.PEAK_DEPLOY_FILE && fs.existsSync(process.env.PEAK_DEPLOY_FILE)
    ? (JSON.parse(fs.readFileSync(process.env.PEAK_DEPLOY_FILE, 'utf8')).markets ?? []).filter((m) => m.free === false).map((m) => m.appId)
    : [],
);

const { connection, program } = connect(RPC, KEEPERS[0]);
const cranker = KEEPERS[0];

function log(event, data = {}) {
  const line = JSON.stringify({ at: new Date().toISOString(), event, ...data });
  fs.appendFileSync(LOG, line + '\n');
  console.log(line);
}

const errText = (e) => {
  const logs = e?.logs ?? e?.transactionLogs;
  const anchorLine = logs?.find?.((l) => l.includes('Error Code'));
  return (anchorLine ?? e?.message ?? String(e)).slice(0, 300);
};

// appId -> last hour audited, seeded from the log so a restart does not repeat audit lines.
const audited = auditedFromLog(recent(LOG, 2000));

async function readSources(appId, chart, wantCommunity) {
  const reads = { live: null, chart: null, community: null };
  try { reads.live = await currentPlayers(appId); } catch (e) { log('source-failed', { appId, source: SOURCES[0], error: errText(e) }); }
  const row = chart?.ranks.find((r) => r.appId === appId);
  if (row) reads.chart = { players: row.players, readAt: chart.readAt };
  // steamcommunity.com rate-limits per IP (HTTP 429 seen from the VPS), so ask only when keeper 2 could vote.
  if (wantCommunity) {
    try { reads.community = await communityInGame(appId); } catch (e) { log('source-failed', { appId, source: SOURCES[2], error: errText(e) }); }
  }
  // SteamCharts' hourly record: not a vote (it lags an hour), the audit's reference.
  let points = [];
  try { points = (await history(appId)).points; } catch (e) { log('source-failed', { appId, source: 'steamcharts-hourly', error: errText(e) }); }
  return { reads, points };
}

async function votePass(hour) {
  const markets = await readMarkets(program);
  let chart = null;
  try { chart = await topChart(); } catch (e) { log('source-failed', { source: SOURCES[1], error: errText(e) }); }
  for (const m of markets) {
    const { reads, points } = await readSources(m.appId, chart, needsVote(m, 2, hour));
    let cur = m;
    for (const k of voteOrder(hour, KEEPERS.length)) {
      if (!needsVote(cur, k, hour)) continue;
      const players = voteFor(k, reads, hour);
      if (players == null) continue;
      try {
        const sig = await vote(program, KEEPERS[k], m.appId, hour, players);
        log('vote', { appId: m.appId, hour, keeper: k, source: SOURCES[k], players, tx: sig });
      } catch (e) {
        log('vote-failed', { appId: m.appId, hour, keeper: k, players, error: errText(e) });
      }
      // Re-read after each vote: once two agree the hour is closed and the rest stand down.
      cur = { ...(await program.account.market.fetch(m.address)), address: m.address, appId: m.appId };
    }
    const after = cur === m ? await program.account.market.fetch(m.address) : cur;
    if (Number(after.lastHour) === hour && Number(m.lastHour) !== hour) {
      log(Number(after.held) > 0 ? 'hour-held' : 'hour-accepted', {
        appId: m.appId, hour, sample: Number(after.lastAccepted), held: Number(after.held),
        index: Number(after.index), target: Number(after.projected), samples: after.count,
      });
    }
    // Audit the previous closed hour once, against SteamCharts' own point for it.
    const prev = Number(after.lastHour);
    if (prev > 0 && audited.get(m.appId) !== prev && Number(after.held) === 0 && points.length) {
      const a = audit(Number(after.lastAccepted), points, prev);
      if (a.steamcharts != null) {
        audited.set(m.appId, prev);
        log('audit', { appId: m.appId, ...a });
      }
    }
  }
  return markets;
}

async function eventPass(hour, params) {
  const markets = await readMarkets(program);
  let guards = await readGuards(program);
  for (const m of markets) {
    if (guards.has(m.appId)) continue;
    try {
      const tx = await initGuard(program, cranker, m.appId);
      log('guard-created', { appId: m.appId, tx });
    } catch (e) {
      log('guard-failed', { appId: m.appId, error: errText(e) });
    }
  }
  guards = await readGuards(program);
  let items;
  try {
    items = await storeItems(markets.map((m) => m.appId));
  } catch (e) {
    log('source-failed', { source: 'steam-store', error: errText(e) });
    return;
  }
  for (const m of markets) {
    const g = guards.get(m.appId);
    if (!g) continue;
    const pause = eventPause(items.get(m.appId), { nowHour: hour, minDiscountPct: MIN_DISCOUNT, paidAtListing: PAID_AT_LISTING.has(m.appId) });
    for (let k = 0; k < KEEPERS.length; k++) {
      if (!needsPauseVote(g, k, pause, hour)) continue;
      try {
        const tx = await postEvent(program, KEEPERS[k], m.appId, pause.untilHour);
        log('event-vote', { appId: m.appId, keeper: k, untilHour: pause.untilHour, reason: pause.reason, tx });
      } catch (e) {
        log('event-vote-failed', { appId: m.appId, keeper: k, untilHour: pause.untilHour, error: errText(e) });
      }
    }
  }
  const after = await readGuards(program);
  for (const m of markets) {
    const until = after.get(m.appId) ? pausedUntil(after.get(m.appId).until, params.keeperCount, params.quorum) : 0;
    if (until > hour && pausedUntil(guards.get(m.appId)?.until ?? [], params.keeperCount, params.quorum) <= hour) {
      log('market-paused', { appId: m.appId, untilHour: until });
    }
  }
}

async function crankPass(mint, liquidatorToken, params, hour) {
  const markets = new Map((await readMarkets(program)).map((m) => [m.address.toBase58(), m]));
  const guards = await readGuards(program);
  const positions = await readPositions(program);
  for (const p of positions) {
    const m = markets.get(p.market.toBase58());
    if (!m) continue;
    const status = statusName(p.status);
    const ready = Number(m.lastHour) > Number(p.afterHour);
    try {
      if (status === 'pending' && ready) {
        const g = guards.get(m.appId);
        // A paused market holds its orders: the owner may cancel; the fill waits for the pause to end.
        if (g && pausedUntil(g.until, params.keeperCount, params.quorum) > hour) continue;
        const tx = await fill(program, cranker, p, m.appId);
        log('filled', { appId: m.appId, owner: p.owner.toBase58(), id: Number(p.id), tx });
        continue;
      }
      if (status === 'closing' && ready) {
        const tx = await settle(program, cranker, p, mint);
        log('settled', { appId: m.appId, owner: p.owner.toBase58(), id: Number(p.id), tx });
        continue;
      }
    } catch (e) {
      log('crank-failed', { appId: m.appId, owner: p.owner.toBase58(), id: Number(p.id), status, error: errText(e) });
      continue;
    }
    if (status === 'open' || status === 'closing') {
      const call = liquidateCall(program, cranker, p, mint, liquidatorToken);
      try {
        await call.simulate();
      } catch {
        continue; // healthy, stale or held: the program refused, nothing to do
      }
      try {
        const tx = await liquidateCall(program, cranker, p, mint, liquidatorToken).rpc();
        log('liquidated', { appId: m.appId, owner: p.owner.toBase58(), id: Number(p.id), tx });
      } catch (e) {
        log('liquidate-failed', { appId: m.appId, owner: p.owner.toBase58(), id: Number(p.id), error: errText(e) });
      }
    }
  }
}

async function main() {
  const config = await readConfig(program);
  if (!config) throw new Error('PEAK is not initialised on this cluster; run scripts/setup.mjs first');
  const onChain = config.params.keepers.slice(0, config.params.keeperCount).map((k) => k.toBase58());
  KEEPERS.forEach((k, i) => {
    if (onChain[i] !== k.publicKey.toBase58()) throw new Error(`keeper key ${i} is ${k.publicKey.toBase58()}, the program expects ${onChain[i]}`);
  });
  const mint = config.collateralMint;
  const liq = await getOrCreateAssociatedTokenAccount(connection, cranker, mint, cranker.publicKey);
  log('keeper-started', { keepers: onChain, quorum: config.params.quorum, mint: mint.toBase58(), tick: TICK });

  for (;;) {
    // The program checks hours against its own clock, which can trail wall time;
    // vote for the hour the chain is in, or the vote is refused as HourInFuture.
    let hour;
    try {
      hour = clockHour(await connection.getBlockTime(await connection.getSlot('confirmed')));
    } catch (e) {
      log('pass-failed', { error: `chain clock: ${errText(e)}` });
      await new Promise((r) => setTimeout(r, TICK * 1000));
      continue;
    }
    try {
      await votePass(hour);
      await eventPass(hour, config.params);
      await crankPass(mint, liq.address, config.params, hour);
      log('pass', { hour });
    } catch (e) {
      log('pass-failed', { hour, error: errText(e) });
    }
    await new Promise((r) => setTimeout(r, TICK * 1000));
  }
}

main().catch((e) => {
  log('keeper-crashed', { error: errText(e) });
  process.exit(1);
});

