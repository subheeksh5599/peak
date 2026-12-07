import { useMemo } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NONE, Panel, Reading, Stat, TxLink, Unread } from "@/components/bits";
import { useApi, dedupeLog } from "@/lib/api";
import { players, hourLabel, ago, short, explorerAddr } from "@/lib/format";

const SOURCES = [
  { name: "Steam, per game", detail: "Steam Web API GetNumberOfCurrentPlayers" },
  { name: "Steam top-100 chart", detail: "Steam Web API GetGamesByConcurrentPlayers" },
  { name: "SteamCharts", detail: "Its hourly record, when the newest point falls in the hour" },
];

export function KeepersPage() {
  const { config, markets, log, health } = useApi();
  const rows = useMemo(() => {
    if (!log || !markets) return [];
    // One row per market and hour: each keeper's vote and what the chain accepted.
    const byKey = new Map<string, { appId: number; hour: number; votes: (number | null)[]; txs: (string | null)[]; accepted: number | null; audit: number | null }>();
    for (const l of dedupeLog(log)) {
      if (l.appId == null || l.hour == null) continue;
      const k = `${l.appId}:${l.hour}`;
      if (!byKey.has(k)) byKey.set(k, { appId: l.appId, hour: l.hour, votes: [null, null, null], txs: [null, null, null], accepted: null, audit: null });
      const r = byKey.get(k)!;
      if (l.event === "vote" && l.keeper != null) { r.votes[l.keeper] = l.players ?? null; r.txs[l.keeper] = l.tx ?? null; }
      if (l.event === "hour-accepted") r.accepted = l.sample ?? null;
      if (l.event === "audit") r.audit = l.steamcharts ?? null;
    }
    return [...byKey.values()].sort((a, b) => b.hour - a.hour || a.appId - b.appId).slice(0, 40);
  }, [log, markets]);

  if (!config || !markets) return <Reading />;
  const name = (appId: number) => markets.find((m) => m.appId === appId)?.name ?? `app ${appId}`;
  const failed = dedupeLog(log ?? []).filter((l) => l.event.endsWith("-failed")).slice(-5).reverse();

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-x-4 gap-y-6 rounded-xl border bg-card p-5 sm:gap-x-6 xl:grid-cols-4">
        <Stat label="Last keeper pass" value={ago(health?.lastPass)} sub={health?.ok ? "Running every 5 minutes" : "Late: check the server"} />
        <Stat label="Last hour accepted" value={health?.lastAcceptedHour ? hourLabel(health.lastAcceptedHour) : NONE} />
        <Stat label="Quorum" value={`${config.params.quorum} of ${config.params.keeperCount}`} sub={`Within ${Number(config.params.voteToleranceBps) / 100}% of the median`} />
        <Stat label="Jump held above" value={`${Number(config.params.maxJumpBps) / 100}%`} sub="In one hour, until the next confirms" />
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {config.params.keepers.map((k, i) => (
          <Panel key={k}>
            <p className="text-sm text-muted-foreground">Keeper {i}</p>
            <p className="mt-1 font-medium">{SOURCES[i]?.name ?? "Keeper"}</p>
            <p className="text-sm text-muted-foreground">{SOURCES[i]?.detail}</p>
            <a href={explorerAddr(k)} target="_blank" rel="noreferrer" className="num mt-3 inline-block rounded-sm text-sm text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline">{short(k, 6)}</a>
          </Panel>
        ))}
      </div>

      <Panel title="Every vote, hour by hour">
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">No votes in the log yet</p> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Hour</TableHead>
                <TableHead>Game</TableHead>
                <TableHead className="text-right">Keeper 0</TableHead>
                <TableHead className="text-right">Keeper 1</TableHead>
                <TableHead className="text-right">Keeper 2</TableHead>
                <TableHead className="text-right">Accepted</TableHead>
                <TableHead className="text-right">SteamCharts after</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={`${r.appId}:${r.hour}`}>
                  <TableCell className="num">{hourLabel(r.hour)}</TableCell>
                  <TableCell>{name(r.appId)}</TableCell>
                  {r.votes.map((v, i) => (
                    <TableCell key={i} className="num text-right">
                      {v == null ? <Unread /> : <span className="inline-flex items-center gap-2">{players(v)} <TxLink sig={r.txs[i]} iconOnly /></span>}
                    </TableCell>
                  ))}
                  <TableCell className="num text-right font-medium">{players(r.accepted)}</TableCell>
                  <TableCell className="num text-right text-muted-foreground">{players(r.audit)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>

      {failed.length > 0 && (
        <Panel title="Recent refusals">
          <ul className="flex flex-col gap-2 text-sm">
            {failed.map((f, i) => (
              <li key={i} className="flex justify-between gap-4">
                <span className="shrink-0">{f.event.replace("-failed", "")} {f.appId ? name(f.appId) : ""}</span>
                <span className="truncate text-muted-foreground">{(f.error ?? "").replace(/^.*Error Message: /, "")}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}