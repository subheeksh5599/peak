import { create } from "zustand";

// Shapes returned by keeper/src/api.mjs. Money is a string of base units
// (6 decimals); prices are player counts with 6 decimals.

export interface Market {
  appId: number;
  name: string;
  free: boolean | null;
  listedTx: string | null;
  address: string;
  samples: number;
  lastHour: number;
  lastSample: number;
  held: number;
  index: number;
  target: number;
  mark: string | null;
  skew: string;
  oiLong: string;
  oiShort: string;
  pending: string;
  oiCap: string;
  cumDrift: string;
  tradable: boolean;
  /** Clock hour until which new positions are paused around a Steam event, or null. */
  pausedUntilHour?: number | null;
  pauseReason?: string | null;
  status: string;
}

export interface Config {
  programId: string;
  admin: string;
  collateralMint: string;
  lpMint: string;
  vault: string;
  marketCount: number;
  params: {
    keepers: string[];
    keeperCount: number;
    quorum: number;
    voteToleranceBps: string;
    maxLeverageBps: string;
    maintenanceBps: string;
    openFeeBps: string;
    liquidationFeeBps: string;
    maxProfitBps: string;
    maxJumpBps: string;
    fundingBpsPerDay: string;
    skewScale: string;
    maxPremiumBps: string;
    trendHours: number;
    maxTrendBps: string;
    driftHours: string;
    oiPerPlayer: string;
    minSamples: number;
    maxStalenessSecs: string;
  };
}

export interface Pool {
  vault: string;
  tradersCollateral: string;
  reserved: string;
  free: string;
  poolValue: string;
  lpSupply: string;
  sharePrice: string | null;
}

export interface Health {
  ok: boolean;
  lastPass: string | null;
  passAgeSecs: number | null;
  lastVote: string | null;
  lastAcceptedHour: number | null;
}

export interface Position {
  address: string;
  appId: number | null;
  id: string;
  side: "long" | "short";
  status: "pending" | "open" | "closing";
  collateral: string;
  size: string;
  reserve: string;
  afterHour: number;
  waitingForHour: number | null;
  entryPrice: string | null;
  mark?: string;
  pnl?: string;
  drift?: string;
  funding?: string;
  equity?: string;
  maintenance?: string;
  liquidationPrice?: string;
  liquidatable?: boolean;
}

export interface HistoryRow {
  hour: number;
  at: string;
  sample: number;
  held: number;
  index: number;
  target: number;
  samples: number;
  accepted: boolean;
}

export interface LogLine {
  at: string;
  event: string;
  appId?: number;
  hour?: number;
  keeper?: number;
  source?: string;
  players?: number;
  tx?: string;
  error?: string;
  owner?: string;
  id?: number;
  sample?: number;
  index?: number;
  accepted?: number;
  steamcharts?: number | null;
  gap?: number;
}

/**
 * One line per event, market, hour and keeper. The keeper re-logs an hour's audit after a
 * restart, so the raw log repeats lines; the latest copy of each wins, in log order.
 */
export function dedupeLog(lines: LogLine[]): LogLine[] {
  const latest = new Map<string, number>();
  lines.forEach((l, i) => latest.set(`${l.event}|${l.appId ?? ""}|${l.hour ?? ""}|${l.keeper ?? ""}|${l.event.endsWith("-failed") ? l.error ?? "" : ""}`, i));
  const keep = new Set(latest.values());
  return lines.filter((_, i) => keep.has(i));
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`/api/${path}`, { cache: "no-store" });
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

interface Store {
  config: Config | null;
  markets: Market[] | null;
  chainTime: number | null;
  pool: Pool | null;
  health: Health | null;
  log: LogLine[] | null;
  error: string | null;
  updatedAt: number | null;
  history: Record<number, HistoryRow[]>;
  positions: Record<string, Position[]>;
  refresh: () => Promise<void>;
  loadHistory: (appId: number) => Promise<void>;
  loadPositions: (owner: string) => Promise<void>;
}

export const useApi = create<Store>((set, getState) => ({
  config: null,
  markets: null,
  chainTime: null,
  pool: null,
  health: null,
  log: null,
  error: null,
  updatedAt: null,
  history: {},
  positions: {},
  async refresh() {
    try {
      const [config, m, pool, health, log] = await Promise.all([
        getState().config ? Promise.resolve(getState().config!) : get<Config>("config"),
        get<{ chainTime: number; markets: Market[] }>("markets"),
        get<Pool>("pool"),
        get<Health>("health"),
        get<LogLine[]>("log?limit=300"),
      ]);
      set({ config, markets: m.markets, chainTime: m.chainTime, pool, health, log, error: null, updatedAt: Date.now() });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
  async loadHistory(appId) {
    try {
      const rows = await get<HistoryRow[]>(`history?appId=${appId}`);
      set({ history: { ...getState().history, [appId]: rows } });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
  async loadPositions(owner) {
    try {
      const rows = await get<Position[]>(`positions?owner=${owner}`);
      set({ positions: { ...getState().positions, [owner]: rows } });
    } catch (e) {
      set({ error: (e as Error).message });
    }
  },
}));

let polling = false;
export function startPolling(ms = 30_000) {
  if (polling) return;
  polling = true;
  void useApi.getState().refresh();
  setInterval(() => void useApi.getState().refresh(), ms);
}

export interface FaucetResult {
  wallet: string;
  usdc: number;
  sol: number;
  usdcTx: string;
  solTx: string | null;
}

export async function claimFaucet(wallet: string): Promise<FaucetResult> {
  const res = await fetch("/api/faucet", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ wallet }),
  });
  const body = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as FaucetResult;
}
