import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Progress } from "@/components/ui/progress";
import { NONE, Panel, Reading, Stat } from "@/components/bits";
import { useApi, type Market } from "@/lib/api";
import { go } from "@/lib/router";
import { players, usdc, hourLabel, steamArt, pct } from "@/lib/format";

function Status({ m, minSamples }: { m: Market; minSamples: number }) {
  if (m.index === 0) {
    return (
      <div className="flex min-w-32 flex-col gap-1.5">
        <span className="text-sm text-muted-foreground">Opens after {minSamples - m.samples} more {minSamples - m.samples === 1 ? "hour" : "hours"}</span>
        <Progress value={(m.samples / minSamples) * 100} className="h-1" />
      </div>
    );
  }
  if (m.held > 0) return <span className="text-sm text-loss">Paused: a jump is waiting for the next hour</span>;
  if (m.pausedUntilHour) return <span className="text-sm text-loss">Paused for a Steam event{m.pauseReason ? ` (${m.pauseReason})` : ""} until {hourLabel(m.pausedUntilHour)}</span>;
  return <span className="text-sm">{m.tradable ? "Open" : "Stale"}</span>;
}

export function MarketsPage() {
  const { markets, config, pool, health } = useApi();
  if (!markets || !config) return <Reading />;
  const minSamples = config.params.minSamples;
  const open = markets.filter((m) => m.tradable).length;
  const oi = markets.reduce((a, m) => a + Number(m.oiLong) + Number(m.oiShort), 0);
  const sorted = [...markets].sort((a, b) => b.lastSample - a.lastSample);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-xl border bg-card p-5 sm:gap-x-6 xl:grid-cols-4">
        <Stat label="Markets open" value={`${open} of ${markets.length}`} sub={open ? "Trading now" : `First opens at ${hourLabel(Math.max(...markets.map((m) => m.lastHour)) + (minSamples - Math.max(...markets.map((m) => m.samples))) )}`} />
        <Stat label="Open interest" value={usdc(oi)} sub="Test USDC, long plus short" />
        <Stat label="Pool" value={pool ? usdc(pool.poolValue) : NONE} sub="Takes the other side of every trade" />
        <Stat label="Last hour posted" value={health?.lastAcceptedHour ? hourLabel(health.lastAcceptedHour) : NONE} sub="Two of three keepers agreed" />
      </div>

      <Panel title="Games">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Game</TableHead>
              <TableHead className="text-right">Players last hour</TableHead>
              <TableHead className="hidden text-right md:table-cell">24h index</TableHead>
              <TableHead className="text-right">Trend vs yesterday</TableHead>
              <TableHead className="hidden text-right md:table-cell">Open interest</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((m, row) => {
              const trend = m.index > 0 && m.target !== m.index ? m.target / m.index - 1 : null;
              return (
                <TableRow key={m.appId} className="cursor-pointer" onClick={() => go(`/market/${m.appId}`)}>
                  <TableCell>
                    <a href={`#/market/${m.appId}`} className="flex items-center gap-3">
                      <img src={steamArt(m.appId)} alt="" loading={row < 3 ? "eager" : "lazy"} className="hidden h-9 w-[77px] shrink-0 rounded-md object-cover sm:block" />
                      <span className="flex flex-col">
                        <span className="font-medium">{m.name}</span>
                        <span className="text-sm text-muted-foreground">{m.free ? "Free to play" : "Paid"}, Steam app {m.appId}</span>
                      </span>
                    </a>
                  </TableCell>
                  <TableCell className="num text-right">{players(m.lastSample)}</TableCell>
                  <TableCell className="num hidden text-right md:table-cell">{players(m.index)}</TableCell>
                  <TableCell className="num text-right">{trend == null ? <span className="font-sans text-muted-foreground">Needs a day</span> : <span className={trend > 0 ? "text-long" : "text-short"}>{pct(trend, 1)}</span>}</TableCell>
                  <TableCell className="num hidden text-right md:table-cell">{usdc(Number(m.oiLong) + Number(m.oiShort))}</TableCell>
                  <TableCell><Status m={m} minSamples={minSamples} /></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}