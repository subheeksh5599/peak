// Reading the keeper's JSON-lines log, including the copies logrotate leaves
// beside it (keeper.jsonl.1 is yesterday's, .2 the day before, ...; see
// deploy/keeper-vps.sh). Rotation uses copytruncate with no compression, so
// rotated files are plain text and the live file keeps its name and inode.

import fs from 'node:fs';

/** Keep in step with `rotate` in the logrotate config written by deploy/keeper-vps.sh. */
export const ROTATED_KEPT = 14;

/** The newest `limit` parsed lines of one file, newest last. Reads only the file's tail. */
export function tail(file, limit) {
  if (!fs.existsSync(file)) return [];
  const size = fs.statSync(file).size;
  const want = Math.min(size, limit * 600 + 4096);
  const fd = fs.openSync(file, 'r');
  const buf = Buffer.alloc(want);
  fs.readSync(fd, buf, 0, want, size - want);
  fs.closeSync(fd);
  const lines = buf.toString('utf8').split('\n').filter(Boolean);
  if (want < size) lines.shift(); // first line may be cut
  return lines.slice(-limit).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
}

/** The live log and its rotated copies that exist, oldest first. */
export function logFiles(file) {
  const rotated = [];
  for (let n = ROTATED_KEPT; n >= 1; n--) if (fs.existsSync(`${file}.${n}`)) rotated.push(`${file}.${n}`);
  return fs.existsSync(file) ? [...rotated, file] : rotated;
}

/** Every line matching `pred` across the live log and its rotated copies, oldest first. */
export function scan(file, pred) {
  return logFiles(file).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').flatMap((l) => {
    if (!l) return [];
    try { const o = JSON.parse(l); return pred(o) ? [o] : []; } catch { return []; }
  }));
}

/**
 * The newest `limit` lines, reaching into yesterday's rotated copy when the
 * live file was just truncated. Enough to reseed state after a restart.
 */
export function recent(file, limit) {
  const now = tail(file, limit);
  return now.length >= limit ? now : [...tail(`${file}.1`, limit - now.length), ...now];
}
