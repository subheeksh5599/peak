import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NONE, Panel, Reading, Side, reportError, reportTx } from "@/components/bits";
import { useMint, useSigner, useWalletBalances } from "@/components/wallet";
import { useApi, type Position } from "@/lib/api";
import { cancelOrder, closePosition } from "@/lib/chain";
import { usdc, signedUsdc, price, players, hourLabel } from "@/lib/format";

function statusText(p: Position) {
  if (p.status === "pending") return `Fills after ${hourLabel(p.afterHour + 1)}`;
  if (p.status === "closing") return `Pays out after ${hourLabel(p.afterHour + 1)}`;
  return p.liquidatable ? "Below maintenance: can be liquidated" : "Open";
}

export function PositionsPage() {
  const { publicKey } = useWallet();
  const signer = useSigner();
  const mint = useMint();
  const reread = useWalletBalances();
  const { markets, positions, loadPositions, refresh } = useApi();
  const [busy, setBusy] = useState<string | null>(null);
  const owner = publicKey?.toBase58();

  useEffect(() => {
    if (!owner) return;
    void loadPositions(owner);
    const t = setInterval(() => void loadPositions(owner), 30_000);
    return () => clearInterval(t);
  }, [owner, loadPositions]);

  if (!owner) return <Panel><p className="py-8 text-center text-sm text-muted-foreground">Connect a wallet to see your positions</p></Panel>;
  const rows = positions[owner];
  if (!rows || !markets) return <Reading what="Reading your positions" />;
  const name = (appId: number | null) => markets.find((m) => m.appId === appId)?.name ?? `app ${appId}`;

  async function act(p: Position, kind: "close" | "cancel") {
    if (!signer || !mint || p.appId == null) return;
    setBusy(p.address);
    try {
      const sig = kind === "close" ? await closePosition(signer, p.appId, BigInt(p.id)) : await cancelOrder(signer, mint, p.appId, BigInt(p.id));
      reportTx(kind === "close" ? `Close requested: pays out at the next hour's index` : "Order cancelled, collateral returned", sig);
      await Promise.all([loadPositions(owner!), reread(), refresh()]);
    } catch (e) {
      reportError(kind === "close" ? "Not closed" : "Not cancelled", e);
    } finally {
      setBusy(null);
    }
  }

  const equity = rows.reduce((a, p) => a + Number(p.equity ?? p.collateral), 0);

  return (
    <Panel title="Your positions" action={<span className="num text-sm text-muted-foreground">Worth {usdc(equity)} test USDC</span>}>
      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-sm text-muted-foreground">
          No positions yet
          <Button size="sm" variant="outline" nativeButton={false} render={<a href="#/" />}>Pick a game</Button>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Game</TableHead>
              <TableHead>Side</TableHead>
              <TableHead className="text-right">Size</TableHead>
              <TableHead className="text-right">Entry</TableHead>
              <TableHead className="text-right">Mark</TableHead>
              <TableHead className="text-right">Profit</TableHead>
              <TableHead className="text-right">Worth</TableHead>
              <TableHead className="text-right">Liquidated at</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((p) => (
              <TableRow key={p.address}>
                <TableCell><a href={`#/market/${p.appId}`} className="hover:underline">{name(p.appId)}</a></TableCell>
                <TableCell><Side side={p.side} /></TableCell>
                <TableCell className="num text-right">{usdc(p.size)}</TableCell>
                <TableCell className="num text-right">{p.entryPrice ? price(p.entryPrice) : NONE}</TableCell>
                <TableCell className="num text-right">{p.mark ? price(p.mark) : NONE}</TableCell>
                <TableCell className={`num text-right ${p.pnl && Number(p.pnl) < 0 ? "text-loss" : ""}`}>{p.pnl ? signedUsdc(Number(p.pnl) - Number(p.funding ?? 0)) : NONE}</TableCell>
                <TableCell className="num text-right">{usdc(p.equity ?? p.collateral)}</TableCell>
                <TableCell className="num text-right">{p.liquidationPrice ? players(Number(p.liquidationPrice) / 1e6) : NONE}</TableCell>
                <TableCell className={`text-sm ${p.liquidatable ? "text-loss" : "text-muted-foreground"}`}>{statusText(p)}</TableCell>
                <TableCell className="text-right">
                  {p.status === "pending" && <Button size="sm" variant="outline" disabled={busy === p.address} onClick={() => act(p, "cancel")}>Cancel</Button>}
                  {p.status === "open" && <Button size="sm" variant="outline" disabled={busy === p.address} onClick={() => act(p, "close")}>Close</Button>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}