import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scan, recent, logFiles } from '../src/logfile.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'peak-log-'));
const jsonl = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('scan reads logrotate copies oldest first, then the live file', () => {
  const f = path.join(tmp, 'k.jsonl');
  fs.writeFileSync(`${f}.2`, jsonl([{ n: 1 }]));
  fs.writeFileSync(`${f}.1`, jsonl([{ n: 2 }, { n: 3 }]));
  fs.writeFileSync(f, jsonl([{ n: 4 }]));
  assert.deepEqual(logFiles(f), [`${f}.2`, `${f}.1`, f]);
  assert.deepEqual(scan(f, () => true).map((l) => l.n), [1, 2, 3, 4]);
  assert.deepEqual(scan(f, (l) => l.n % 2 === 0).map((l) => l.n), [2, 4]);
});

test('scan still reads the rotated copies while the live file is missing', () => {
  const f = path.join(tmp, 'gone.jsonl');
  fs.writeFileSync(`${f}.1`, jsonl([{ n: 9 }]));
  assert.deepEqual(scan(f, () => true), [{ n: 9 }]);
  assert.deepEqual(scan(path.join(tmp, 'never.jsonl'), () => true), []);
});

test('recent reaches into yesterday when the live file was just truncated', () => {
  const f = path.join(tmp, 'r.jsonl');
  fs.writeFileSync(`${f}.1`, jsonl([{ n: 1 }, { n: 2 }, { n: 3 }]));
  fs.writeFileSync(f, jsonl([{ n: 4 }]));
  assert.deepEqual(recent(f, 3).map((l) => l.n), [2, 3, 4]);
  assert.deepEqual(recent(f, 1).map((l) => l.n), [4], 'a full live tail does not read the old copy');
  fs.writeFileSync(f, '');
  assert.deepEqual(recent(f, 2).map((l) => l.n), [2, 3]);
});
