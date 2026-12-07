// The program's refusal, read out of simulation logs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { refusalFrom, ProgramRefused } from '../src/lib/refusal.ts';

test('an Anchor error becomes its message and code', () => {
  const logs = [
    'Program PEAK111 invoke [1]',
    'Program log: Instruction: FillPosition',
    'Program log: AnchorError thrown in programs/peak/src/lib.rs:412. Error Code: WaitForNextHour. Error Number: 6004. Error Message: Orders fill at the next accepted hour.',
    'Program PEAK111 failed: custom program error: 0x1774',
  ];
  const r = refusalFrom(logs, { InstructionError: [0, { Custom: 6004 }] });
  assert.ok(r instanceof ProgramRefused);
  assert.ok(r instanceof Error);
  assert.equal(r.code, 'WaitForNextHour');
  assert.equal(r.message, 'Orders fill at the next accepted hour', 'trailing period dropped');
});

test('an error line without a message falls back to the whole line', () => {
  const r = refusalFrom(['Program log: Error Code: Stale.'], null);
  assert.equal(r.code, 'Stale');
  assert.equal(r.message, 'Program log: Error Code: Stale');
});

test('insufficient funds or lamports reads as a balance problem', () => {
  for (const l of ['Transfer: insufficient lamports 10, need 20', 'Program log: Error: insufficient funds']) {
    const r = refusalFrom(['Program log: Instruction: OpenPosition', l], 'x');
    assert.equal(r.code, 'InsufficientFunds');
    assert.equal(r.message, 'Not enough balance for this');
  }
});

test('the first Error Code line wins over an insufficient-funds line', () => {
  const r = refusalFrom(['insufficient funds', 'Error Code: OiCap. Error Number: 1. Error Message: Open interest cap reached.'], null);
  assert.equal(r.code, 'OiCap');
});

test('no logs: the raw error, as given or as JSON, with no code', () => {
  assert.deepEqual([refusalFrom(null, 'BlockhashNotFound').message, refusalFrom(null, 'x').code], ['BlockhashNotFound', null]);
  assert.equal(refusalFrom(undefined, { InstructionError: [0, 'InvalidAccountData'] }).message, '{"InstructionError":[0,"InvalidAccountData"]}');
  assert.equal(refusalFrom([], 'AccountNotFound').message, 'AccountNotFound');
});
