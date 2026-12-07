import test from 'node:test';
import assert from 'node:assert/strict';
import { voteFor, needsVote, audit, auditedFromLog } from '../src/sources.mjs';

const H = 500_000; // a clock hour
const at = (min) => H * 3_600_000 + min * 60_000;

test('each keeper votes its own source, only for readings taken in that hour', () => {
  const reads = {
    live: { players: 1_000, readAt: at(3) },
    chart: { players: 1_010, readAt: at(3) },
    history: { players: 990, t: at(-10) }, // last hour's point
  };
  assert.equal(voteFor(0, reads, H), 1_000);
  assert.equal(voteFor(1, reads, H), 1_010);
  assert.equal(voteFor(2, reads, H), null, 'a point from the previous hour must not vote for this one');
  assert.equal(voteFor(2, { ...reads, history: { players: 995, t: at(1) } }, H), 995);
});

test('a missing or zero reading is no vote', () => {
  const reads = { live: { players: 0, readAt: at(3) }, chart: null, history: null };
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
