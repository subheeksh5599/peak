import test from 'node:test';
import assert from 'node:assert/strict';
import { voteFor, voteOrder, needsVote, audit, auditedFromLog } from '../src/sources.mjs';
import { parseCommunityInGame } from '../src/steam.mjs';

const H = 500_000; // a clock hour
const at = (min) => H * 3_600_000 + min * 60_000;

test('each keeper votes its own source, only for readings taken in that hour', () => {
  const reads = {
    live: { players: 1_000, readAt: at(3) },
    chart: { players: 1_010, readAt: at(3) },
    community: { players: 990, readAt: at(-1) }, // read a minute before the hour turned
  };
  assert.equal(voteFor(0, reads, H), 1_000);
  assert.equal(voteFor(1, reads, H), 1_010);
  assert.equal(voteFor(2, reads, H), null, 'a reading from the previous hour must not vote for this one');
  assert.equal(voteFor(2, { ...reads, community: { players: 995, readAt: at(1) } }, H), 995);
  assert.equal(voteFor(0, { ...reads, live: { players: 1_000, readAt: at(60) } }, H), null, 'nor one from the next hour');
});

test('the vote order rotates each hour, so every source is in the deciding pair two hours in three', () => {
  assert.deepEqual(voteOrder(0, 3), [0, 1, 2]);
  assert.deepEqual(voteOrder(1, 3), [1, 2, 0]);
  assert.deepEqual(voteOrder(2, 3), [2, 0, 1]);
  assert.deepEqual(voteOrder(H, 3), voteOrder(H % 3, 3));
  const firstTwo = [0, 1, 2].flatMap((h) => voteOrder(h, 3).slice(0, 2));
  for (const k of [0, 1, 2]) assert.equal(firstTwo.filter((x) => x === k).length, 2, `keeper ${k}`);
  assert.deepEqual(voteOrder(7, 1), [0]);
});

test('the community hub count is parsed from the page, or null when the page shows none', () => {
  const page = (n) => `<div class="apphub_Stats"><span class="apphub_NumInApp">${n} In-Game</span></div>`;
  assert.equal(parseCommunityInGame(page('970,867')), 970_867);
  assert.equal(parseCommunityInGame(page('54187')), 54_187);
  assert.equal(parseCommunityInGame(page('1.012.171')), 1_012_171, 'some locales group with dots');
  assert.equal(parseCommunityInGame(page('0')), null, 'zero is no reading');
  assert.equal(parseCommunityInGame('<div id="app_agegate">Content warning</div>'), null, 'the age check page');
  assert.equal(parseCommunityInGame(''), null);
});

test('a missing or zero reading is no vote', () => {
  const reads = { live: { players: 0, readAt: at(3) }, chart: null, community: null };
  assert.equal(voteFor(0, reads, H), null);
  assert.equal(voteFor(1, reads, H), null);
});

test('a keeper does not vote twice, nor for an hour the chain already closed', () => {
  assert.equal(needsVote({ lastHour: H - 1, pendingHour: 0, voted: 0 }, 0, H), true);
  assert.equal(needsVote({ lastHour: H - 1, pendingHour: H, voted: 0b001 }, 0, H), false);
  assert.equal(needsVote({ lastHour: H - 1, pendingHour: H, voted: 0b001 }, 1, H), true);
  assert.equal(needsVote({ lastHour: H, pendingHour: 0, voted: 0 }, 2, H), false);
});

test('the audit compares the accepted count with the independent hourly record', () => {
  const pts = [{ t: at(-50), players: 900 }, { t: at(5), players: 1_050 }];
  assert.deepEqual(audit(1_000, pts, H), { hour: H, accepted: 1_000, steamcharts: 1_050, gap: 0.0476 });
  assert.deepEqual(audit(1_000, [], H), { hour: H, accepted: 1_000, steamcharts: null });
});
test('a restart reseeds the audited hours from the log, newest hour per app', () => {
  const lines = [
    { event: 'audit', appId: 730, hour: H - 2 },
    { event: 'audit', appId: 730, hour: H - 1 },
    { event: 'vote', appId: 570, hour: H },
    { event: 'audit', appId: 570, hour: H - 1 },
    { event: 'audit', appId: 730, hour: H - 3 }, // a late duplicate never lowers the mark
    { event: 'audit', appId: '730', hour: H }, // malformed lines are ignored
    null,
  ];
  assert.deepEqual([...auditedFromLog(lines)], [[730, H - 1], [570, H - 1]]);
  assert.equal(auditedFromLog([]).size, 0);
});