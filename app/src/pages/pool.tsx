import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NONE, Panel, Reading, Stat, reportError, reportTx } from "@/components/bits";
import { useMint, useSigner, useWalletBalances } from "@/components/wallet";
import { useApi } from "@/lib/api";
import { useBalances } from "@/lib/balances";
import { depositLiquidity, withdrawLiquidity } from "@/lib/chain";
import { usdc } from "@/lib/format";

const USDC = 1_000_000;

export function PoolPage() {
  const { pool, markets, refresh } = useApi();
  const { connected } = useWallet();
  const signer = useSigner();
  const mint = useMint();
  const reread = useWalletBalances();
  const { usdc: wallet, lp } = useBalances();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  if (!pool || !markets) return <Reading />;

  const share = Number(pool.sharePrice ?? 1);
  const mine = lp != null ? (Number(lp) / USDC) * share : null;
  const n = Number(amount) || 0;
  const base = BigInt(Math.round(n * USDC));
  const limit = mode === "deposit" ? wallet : lp;
  const free = Number(pool.free) / USDC;
  const problem = !connected ? "Connect a wallet" : n <= 0 ? "Enter an amount" : limit != null && base > limit ? (mode === "deposit" ? "More than your test USDC" : "More than your shares") : mode === "withdraw" && n * share > free ? `Only ${free.toLocaleString("en-US")} is free to leave` : null;

  async function submit() {
    if (!signer || !mint) return;
    setBusy(true);
    try {
      const ids = markets!.map((m) => m.appId);
      const sig = mode === "deposit" ? await depositLiquidity(signer, mint, base, ids) : await withdrawLiquidity(signer, mint, base, ids);
      reportTx(mode === "deposit" ? `${n.toLocaleString("en-US")} test USDC added to the pool` : `${n.toLocaleString("en-US")} shares withdrawn`, sig);
      setAmount("");
      await Promise.all([reread(), refresh()]);
    } catch (e) {
      reportError(mode === "deposit" ? "Not deposited" : "Not withdrawn", e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="grid grid-cols-1 gap-6 rounded-xl border bg-card p-5 sm:grid-cols-3">
          <Stat label="Pool value" value={usdc(pool.poolValue)} sub="Marked to every open position" />
          <Stat label="Share price" value={share.toFixed(6)} sub="Test USDC per share" />
          <Stat label="Your shares are worth" value={mine == null ? NONE : mine.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} />
        </div>
        <Panel title="Where the money is">
          <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-3 text-sm">
            <dt className="text-muted-foreground">In the vault</dt><dd className="num text-right">{usdc(pool.vault)}</dd>
            <dt className="text-muted-foreground">Traders' collateral</dt><dd className="num text-right">{usdc(pool.tradersCollateral)}</dd>
            <dt className="text-muted-foreground">Set aside for the most open positions can win</dt><dd className="num text-right">{usdc(pool.reserved)}</dd>
            <dt className="text-muted-foreground">Free to withdraw</dt><dd className="num text-right">{usdc(pool.free)}</dd>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">The pool is the other side of every trade. It earns open fees, funding from the crowded side and what losing traders leave behind, and pays winners up to the amount it set aside for them.</p>
        </Panel>
      </div>
      <Panel title="Provide liquidity" className="lg:self-start">
        <div className="flex flex-col gap-5">
          <Tabs value={mode} onValueChange={(v) => { setMode(v as "deposit" | "withdraw"); setAmount(""); }}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="deposit">Deposit</TabsTrigger>
              <TabsTrigger value="withdraw">Withdraw</TabsTrigger>
            </TabsList>
          </Tabs>
          <label className="flex flex-col gap-2">
            <span className="flex justify-between text-sm">
              <span>{mode === "deposit" ? "Test USDC" : "Shares"}</span>
              <button type="button" className="num rounded-sm text-muted-foreground transition-colors hover:text-foreground" onClick={() => limit != null && setAmount((Number(limit) / USDC).toString())}>
                Max {limit == null ? NONE : usdc(limit.toString())}
              </button>
            </span>
            <Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} className="num h-10" aria-label={mode === "deposit" ? "Test USDC to deposit" : "Shares to withdraw"} />
          </label>
          <p className="text-sm text-muted-foreground tabular-nums">{mode === "deposit" ? `Buys about ${(n / share).toLocaleString("en-US", { maximumFractionDigits: 2 })} shares` : `Returns about ${(n * share).toLocaleString("en-US", { maximumFractionDigits: 2 })} test USDC`}</p>
          <Button size="lg" disabled={!!problem || busy} onClick={submit} data-testid="pool-submit">
            {busy ? "Waiting for the wallet" : problem ?? (mode === "deposit" ? "Deposit" : "Withdraw")}
          </Button>
        </div>
      </Panel>
    </div>
  );
}