import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventPause, needsPauseVote, pausedUntil, MAX_PAUSE_HOURS, TAIL_HOURS, HOUR_SECS } from '../src/events.mjs';

const NOW = 499_090; // a clock hour
const opts = { nowHour: NOW, minDiscountPct: 50, paidAtListing: true };

// Shapes copied from IStoreBrowseService/GetItems responses.
const plain = { appid: 252490, best_purchase_option: { final_price_in_cents: '3999' } };
const sale = (pct, endHour) => ({
  appid: 1623730,
  best_purchase_option: { discount_pct: pct, active_discounts: [{ discount_amount: '900', discount_end_date: endHour * HOUR_SECS }] },
});

test('a game at full price calls for no pause', () => {
  assert.equal(eventPause(plain, opts), null);
  assert.equal(eventPause(undefined, opts), null);
});

test('a shallow discount is left to the market', () => {
  assert.equal(eventPause(sale(30, NOW + 72), opts), null);
});

test('a deep discount pauses until a day after it ends', () => {
  assert.deepEqual(eventPause(sale(60, NOW + 72), opts), { untilHour: NOW + 72 + TAIL_HOURS, reason: '60% discount' });
});

test('a free weekend pauses until a day after it ends, even on a free game listing rule', () => {
  const fw = { appid: 1, free_weekend: { start_time: (NOW - 2) * HOUR_SECS, end_time: (NOW + 50) * HOUR_SECS } };
  assert.deepEqual(eventPause(fw, { ...opts, paidAtListing: false }), { untilHour: NOW + 50 + TAIL_HOURS, reason: 'free weekend' });
});

test('a free weekend that already ended calls for nothing', () => {
  const fw = { appid: 1, free_weekend: { start_time: (NOW - 80) * HOUR_SECS, end_time: (NOW - 10) * HOUR_SECS } };
  assert.equal(eventPause(fw, opts), null);
});

test('a paid game that turns free-to-play pauses for the longest the program allows', () => {
  assert.deepEqual(eventPause({ appid: 2, is_free: true }, opts), { untilHour: NOW + MAX_PAUSE_HOURS, reason: 'went free-to-play' });
  assert.equal(eventPause({ appid: 730, is_free: true }, { ...opts, paidAtListing: false }), null, 'a game that was free when listed is not an event');
});

test('a pause is capped at what the program accepts', () => {
  assert.equal(eventPause(sale(90, NOW + 1000), opts).untilHour, NOW + MAX_PAUSE_HOURS);
});

test('a keeper only raises its own vote, so an ended sale never cuts its tail short', () => {
  const guard = { until: [NOW + 30, 0, 0] };
  assert.equal(needsPauseVote(guard, 0, { untilHour: NOW + 40 }, NOW), true);
  assert.equal(needsPauseVote(guard, 0, { untilHour: NOW + 20 }, NOW), false);
  assert.equal(needsPauseVote(guard, 0, null, NOW), false);
  assert.equal(needsPauseVote(guard, 1, { untilHour: NOW + 20 }, NOW), true);
});

test('the market is paused only as long as a quorum of keepers agree (mirrors the program)', () => {
  assert.equal(pausedUntil([NOW + 30, 0, 0], 3, 2), 0, 'one keeper alone pauses nothing');
  assert.equal(pausedUntil([NOW + 30, NOW + 40, 0], 3, 2), NOW + 30);
  assert.equal(pausedUntil([NOW + 30, NOW + 40, NOW + 50, 0, 0], 3, 2), NOW + 40);
  assert.equal(pausedUntil([NOW + 30, NOW + 40, NOW + 50, NOW + 99, 0], 3, 2), NOW + 40, 'only configured keepers count');
});
