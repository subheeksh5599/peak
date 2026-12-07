// Formatting. One format per kind of number across the whole console.

const USDC = 1_000_000;

/** Test USDC from base units: 1,234.50 */
export function usdc(base: string | number | bigint | null | undefined, digits = 2): string {
  if (base == null) return "—";
  const n = Number(base) / USDC;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Signed test USDC: +12.40 / −3.10, never −0.00 */
export function signedUsdc(base: string | number | null | undefined): string {
  if (base == null) return "—";
  const n = Number(base) / USDC;
  const r = Math.round(n * 100) / 100;
  if (r === 0) return "0.00";
  return (r > 0 ? "+" : "−") + Math.abs(r).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** A player count: 1,069,335 */
export function players(n: number | null | undefined): string {
  if (n == null || n === 0) return "—";
  return Math.round(n).toLocaleString("en-US");
}

/** A price string (players × 1e6) as players with two decimals. */
export function price(p: string | null | undefined): string {
  if (p == null) return "—";
  const n = Number(p) / 1_000_000;
  return n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function pct(fraction: number, digits = 2): string {
  const r = Math.round(fraction * 100 * 10 ** digits) / 10 ** digits;
  if (r === 0) return (0).toFixed(digits) + "%";
  return (r > 0 ? "+" : "−") + Math.abs(r).toFixed(digits) + "%";
}

export function bps(b: string | number): string {
  return (Number(b) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 }) + "%";
}

/** Unix hour → "16:00 UTC" */
export function hourLabel(hour: number): string {
  const d = new Date(hour * 3_600_000);
  return d.toISOString().slice(11, 16) + " UTC";
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

export function short(key: string | null | undefined, n = 4): string {
  if (!key) return "—";
  return `${key.slice(0, n)}…${key.slice(-n)}`;
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
export const steamArt = (appId: number) => `https://cdn.cloudflare.steamstatic.com/steam/apps/${appId}/header.jpg`;
export const steamStore = (appId: number) => `https://store.steampowered.com/app/${appId}/`;
