import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { NONE, Panel, Reading, Stat, TxLink, reportError, reportTx } from "@/components/bits";
import { useMint, useSigner, useWalletBalances } from "@/components/wallet";
import { useApi, dedupeLog, type Market, type Config } from "@/lib/api";
import { useBalances } from "@/lib/balances";
import { openPosition } from "@/lib/chain";
import { players, price, usdc, hourLabel, steamArt, steamStore, explorerAddr, bps, pct } from "@/lib/format";

const USDC = 1_000_000;

/** Round axis steps (1, 2 or 5 times a power of ten) around the values actually read. */
function niceScale(lo: number, hi: number) {
  const span = Math.max(hi - lo, Math.abs(hi) * 0.01, 1);
  const raw = span / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? 10 * pow;
  const start = Math.max(0, Math.floor(lo / step) * step);
  const end = Math.ceil(hi / step) * step === start ? start + step : Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(v);
  return { domain: [start, end] as [number, number], ticks };
}

const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)", fontFamily: "var(--font-mono)" };

function HistoryChart({ appId }: { appId: number }) {
  const rows = useApi((s) => s.history[appId]);
  const load = useApi((s) => s.loadHistory);
  useEffect(() => {
    void load(appId);
    const t = setInterval(() => void load(appId), 60_000);
    return () => clearInterval(t);
  }, [appId, load]);
  const data = useMemo(
    () => (rows ?? []).map((r) => ({ hour: hourLabel(r.hour).slice(0, 5), players: r.sample, index: r.index || null })),
    [rows],
  );
  if (!rows) return <Reading what="Reading the hourly record" />;
  if (rows.length === 0) return <Reading what="No hour accepted yet" />;
  const values = data.flatMap((d) => (d.index ? [d.players, d.index] : [d.players]));
  const { domain, ticks } = niceScale(Math.min(...values), Math.max(...values));
  const hasIndex = data.some((d) => d.index);
  return (
    <div className="flex flex-col gap-3">
      <div className="h-72 w-full">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
            <XAxis dataKey="hour" tickLine={false} axisLine={false} tick={AXIS_TICK} minTickGap={24} padding={{ left: 12, right: 12 }} />
            <YAxis domain={domain} ticks={ticks} tickLine={false} axisLine={false} width={76} tick={AXIS_TICK} tickFormatter={(v: number) => Math.round(v).toLocaleString("en-US")} />
            <Tooltip
              cursor={{ stroke: "var(--chart-grid)" }}
              contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8, fontFamily: "var(--font-mono)", fontSize: 12 }}
              formatter={(v, name) => [Number(v).toLocaleString("en-US"), name === "players" ? "Players that hour" : "24h index"]}
            />
            <Line dataKey="players" stroke="var(--chart-count)" strokeWidth={1} dot={{ r: 2.5, fill: "var(--chart-count)", strokeWidth: 0 }} activeDot={{ r: 4, strokeWidth: 0, fill: "var(--chart-count)" }} isAnimationActive={false} />
            <Line dataKey="index" stroke="var(--foreground)" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-px w-4 bg-(--chart-count)" />Players each hour, as two keepers agreed</li>
        <li className="flex items-center gap-2"><span aria-hidden="true" className="h-0.5 w-4 bg-foreground" />24h index trades settle on{hasIndex ? "" : `, drawn once ${rows.length < 24 ? "enough hours exist" : "a day exists"}`}</li>
      </ul>
    </div>
  );
}

function Ticket({ m, config }: { m: Market; config: Config }) {
  const signer = useSigner();
  const mint = useMint();
  const { connected } = useWallet();
  const reread = useWalletBalances();
  const balance = useBalances((s) => s.usdc);
  const loadPositions = useApi((s) => s.loadPositions);
  const refresh = useApi((s) => s.refresh);
  const [side, setSide] = useState<"long" | "short">("long");
  const [amount, setAmount] = useState("100");
  const [lev, setLev] = useState(2);
  const [busy, setBusy] = useState(false);
  const [lastSig, setLastSig] = useState<string | null>(null);

  const p = config.params;
  const maxLev = Number(p.maxLeverageBps) / 10_000;
  const collateral = Math.max(0, Number(amount) || 0);
  const fee = (collateral * Number(p.openFeeBps)) / 10_000;
  const posted = collateral - fee;
  const size = posted * lev;
  const maint = (size * Number(p.maintenanceBps)) / 10_000;
  const mark = m.mark ? Number(m.mark) / 1e6 : m.index;
  // Where equity would meet maintenance if it filled at today's mark (no funding yet).
  const liq = size > 0 && mark > 0 ? mark * (1 + (side === "long" ? -1 : 1) * ((posted - maint) / size)) : null;
  const cap = Number(m.oiCap) / USDC;
  const used = (Number(m.oiLong) + Number(m.oiShort) + Number(m.pending)) / USDC;
  const nextHour = m.lastHour + 1;

  const problem = !connected
    ? "Connect a wallet to trade"
    : !m.tradable
      ? m.index === 0 ? `Opens after ${p.minSamples - m.samples} more hours of counts` : m.held > 0 ? "Paused until the next hour confirms a jump" : m.pausedUntilHour ? `Paused for a Steam event${m.pauseReason ? ` (${m.pauseReason})` : ""} until ${hourLabel(m.pausedUntilHour)}; closing still works` : "The index is stale"
      : collateral <= 0
        ? "Enter an amount"
        : balance != null && BigInt(Math.round(collateral * USDC)) > balance
          ? "More than your test USDC"
          : used + size > cap
            ? `Market full: ${usdc((cap - used) * USDC)} of room left`
            : null;

  async function place() {
    if (!signer || !mint) return;
    setBusy(true);
    try {
      const { sig } = await openPosition(signer, mint, m.appId, side, BigInt(Math.round(collateral * USDC)), Math.round(lev * 10_000));
      setLastSig(sig);
      reportTx(`${side === "long" ? "Long" : "Short"} order placed: fills at the ${hourLabel(nextHour)} price`, sig);
      await Promise.all([reread(), loadPositions(signer.publicKey.toBase58()), refresh()]);
    } catch (e) {
      reportError("Order not placed", e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Place an order" className="lg:sticky lg:top-20 lg:self-start">
      <div className="flex flex-col gap-5">
        <ToggleGroup value={[side]} onValueChange={(v: string[]) => v[0] && setSide(v[0] as "long" | "short")} className="grid w-full grid-cols-2" variant="outline">
          <ToggleGroupItem value="long" className="data-pressed:bg-long data-pressed:text-white">Long: players rise</ToggleGroupItem>
          <ToggleGroupItem value="short" className="data-pressed:bg-short data-pressed:text-white">Short: players leave</ToggleGroupItem>
        </ToggleGroup>

        <label className="flex flex-col gap-2">
          <span className="flex justify-between text-sm"><span>Collateral</span><span className="num text-muted-foreground">You have {balance == null ? NONE : usdc(balance.toString())}</span></span>
          <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-10" aria-label="Collateral in test USDC" />
        </label>

        <div className="flex flex-col gap-3">
          <span className="flex justify-between text-sm"><span>Leverage</span><span className="num">{lev.toFixed(1)}x</span></span>
          <Slider value={[lev]} min={1} max={maxLev} step={0.5} onValueChange={(v) => setLev(Array.isArray(v) ? v[0] : (v as number))} thumbLabel="Leverage" />
        </div>

        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Fee</dt><dd className="num text-right">{fee.toFixed(2)}</dd>
          <dt className="text-muted-foreground">Size</dt><dd className="num text-right">{size.toLocaleString("en-US", { maximumFractionDigits: 2 })}</dd>
          <dt className="text-muted-foreground">Fills at</dt><dd className="num text-right">{hourLabel(nextHour)} index</dd>
          <dt className="text-muted-foreground">Liquidated near</dt><dd className="num text-right">{liq ? players(liq) : NONE}</dd>
          <dt className="text-muted-foreground">Most it can win</dt><dd className="num text-right">{(size * Number(p.maxProfitBps) / 10_000).toLocaleString("en-US", { maximumFractionDigits: 2 })}</dd>
        </dl>

        <Button size="lg" disabled={!!problem || busy} onClick={place} data-testid="place-order">
          {busy ? "Waiting for the wallet" : problem ?? `${side === "long" ? "Go long" : "Go short"} ${m.name}`}
        </Button>
        {lastSig && <p className="text-sm text-muted-foreground">Placed <TxLink sig={lastSig} />. The keeper fills it once the {hourLabel(nextHour)} count is in; see Positions.</p>}
        <p className="text-sm text-muted-foreground">Nobody fills at the number on screen: your order takes the first index posted after you click. Joining the crowded side costs up to {bps(p.maxPremiumBps)} more.</p>
      </div>
    </Panel>
  );
}

export function MarketPage({ appId }: { appId: number }) {
  const { markets, config, log } = useApi();
  const m = markets?.find((x) => x.appId === appId);
  if (!markets || !config) return <Reading />;
  if (!m) return <Reading what={`No market for Steam app ${appId}`} />;
  const trend = m.index > 0 && m.target !== m.index ? m.target / m.index - 1 : null;
  const votes = dedupeLog(log ?? []).filter((l) => l.appId === appId && (l.event === "vote" || l.event === "hour-accepted" || l.event === "audit")).slice(-12).reverse();

  return (
    <div className="flex flex-col gap-6">
      <a href="#/" className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Markets</a>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section className="overflow-hidden rounded-xl border bg-card">
            <div className="grid grid-cols-1 xl:grid-cols-[280px_minmax(0,1fr)]">
              <img src={steamArt(m.appId)} alt={`${m.name} on Steam`} className="aspect-[460/215] w-full object-cover xl:h-full" />
              <div className="flex flex-col justify-between gap-4 p-5">
                <div>
                  <h2 className="mb-1 text-2xl font-medium">{m.name}</h2>
                  <p className="text-sm text-muted-foreground">{m.free ? "Free to play" : "Paid"} on Steam, <a className="underline-offset-4 transition-colors hover:text-foreground hover:underline" href={steamStore(m.appId)} target="_blank" rel="noreferrer">app {m.appId}</a></p>
                  <p className="text-sm text-muted-foreground"><a className="inline-flex items-center gap-1 whitespace-nowrap underline-offset-4 transition-colors hover:text-foreground hover:underline" href={explorerAddr(m.address)} target="_blank" rel="noreferrer">Market account <ExternalLink className="size-3" /></a></p>
                </div>
                <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                  <Stat label="Last hour" value={players(m.lastSample)} />
                  <Stat label="24h index" value={players(m.index)} sub={m.index === 0 ? `${m.samples}/${config.params.minSamples} hours` : undefined} />
                  <Stat label="Mark" value={m.mark ? price(m.mark) : NONE} />
                  <Stat label="Trend vs yesterday" value={trend == null ? NONE : pct(trend, 1)} sub={trend == null ? "Needs a day of counts" : "Longs pay shorts for it"} />
                </div>
              </div>
            </div>
          </section>

          <Panel title="Players each hour">
            <HistoryChart appId={appId} />
          </Panel>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
            <Panel title="Open interest">
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Long</dt><dd className="num text-right">{usdc(m.oiLong)}</dd>
                <dt className="text-muted-foreground">Short</dt><dd className="num text-right">{usdc(m.oiShort)}</dd>
                <dt className="text-muted-foreground">Waiting to fill</dt><dd className="num text-right">{usdc(m.pending)}</dd>
                <dt className="text-muted-foreground">Cap at this audience</dt><dd className="num text-right">{m.index ? usdc(m.oiCap) : NONE}</dd>
              </dl>
            </Panel>
            <Panel title="Keeper record">
              {votes.length === 0 ? <p className="text-sm text-muted-foreground">Nothing in the keeper log yet</p> : (
                <ul className="flex max-h-48 flex-col gap-2 overflow-y-auto text-sm">
                  {votes.map((v, i) => (
                    <li key={`${v.event}:${v.hour}:${v.keeper ?? ""}`} className="flex justify-between gap-3">
                      <span className="text-muted-foreground">
                        {v.event === "vote" ? `Keeper ${v.keeper} voted` : v.event === "audit" ? "SteamCharts said" : "Accepted"} {v.hour ? hourLabel(v.hour) : ""}
                      </span>
                      <span className="num flex items-center gap-2">
                        {players(v.event === "vote" ? v.players : v.event === "audit" ? v.steamcharts : v.sample)}
                        <span className="inline-flex w-3">{v.tx && <TxLink sig={v.tx} iconOnly />}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
        </div>
        <Ticket m={m} config={config} />
      </div>
    </div>
  );
}