import { useEffect, useMemo, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletReadyState } from "@solana/wallet-adapter-base";
import { PublicKey } from "@solana/web3.js";
import { ChevronDown, Droplet, LogOut, Copy, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { useApi, claimFaucet } from "@/lib/api";
import { useBalances } from "@/lib/balances";
import { usdc, short, explorerAddr, explorerTx } from "@/lib/format";
import type { WalletLike } from "@/lib/chain";

/** The signer pages hand to lib/chain, or null when no wallet is connected. */
export function useSigner(): WalletLike | null {
  const { publicKey, sendTransaction } = useWallet();
  return useMemo(() => (publicKey ? { publicKey, sendTransaction: (tx, c) => sendTransaction(tx, c) } : null), [publicKey, sendTransaction]);
}

export function useMint(): PublicKey | null {
  const mint = useApi((s) => s.config?.collateralMint);
  return useMemo(() => (mint ? new PublicKey(mint) : null), [mint]);
}

/** Re-read the wallet's balances now and whenever the wallet or mint changes. */
export function useWalletBalances() {
  const { publicKey } = useWallet();
  const mint = useMint();
  const read = useBalances((s) => s.read);
  useEffect(() => {
    void read(publicKey, mint);
  }, [publicKey, mint, read]);
  return () => read(publicKey, mint);
}

export function WalletButton() {
  const { wallets, select, connect, disconnect, publicKey, wallet, connecting } = useWallet();
  const balances = useBalances();
  const reread = useWalletBalances();
  const [claiming, setClaiming] = useState(false);
  const installed = wallets.filter((w) => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  useEffect(() => {
    if (wallet && !publicKey && !connecting) connect().catch(() => {});
  }, [wallet, publicKey, connecting, connect]);

  async function faucet() {
    if (!publicKey) return;
    setClaiming(true);
    try {
      const r = await claimFaucet(publicKey.toBase58());
      toast.add({
        title: `${r.usdc.toLocaleString("en-US")} test USDC sent`,
        description: r.sol ? `Plus ${r.sol} SOL for fees` : "You already had fee money",
        type: "success",
        actionProps: { children: "View", onClick: () => window.open(explorerTx(r.usdcTx), "_blank") },
      });
      await reread();
    } catch (e) {
      toast.add({ title: "Faucet refused", description: (e as Error).message, type: "error" });
    } finally {
      setClaiming(false);
    }
  }

  if (!publicKey) {
    if (installed.length === 0) {
      return (
        <Button nativeButton={false} render={<a href="https://phantom.com/download" target="_blank" rel="noreferrer" />} size="sm">
          Install a Solana wallet
        </Button>
      );
    }
    if (installed.length === 1) {
      return (
        <Button size="sm" disabled={connecting} onClick={() => select(installed[0].adapter.name)}>
          {connecting ? "Connecting" : `Connect ${installed[0].adapter.name}`}
        </Button>
      );
    }
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" disabled={connecting} />}>
          {connecting ? "Connecting" : "Connect wallet"}
          <ChevronDown className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Wallets on this browser</DropdownMenuLabel>
            {installed.map((w) => (
              <DropdownMenuItem key={w.adapter.name} onClick={() => select(w.adapter.name)}>
                <img src={w.adapter.icon} alt="" className="size-4 rounded-sm" />
                {w.adapter.name}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const key = publicKey.toBase58();
  const empty = balances.usdc === 0n;
  return (
    <div className="flex items-center gap-2">
      {empty && (
        <Button size="sm" variant="outline" onClick={faucet} disabled={claiming} data-testid="faucet">
          <Droplet className="size-4" />
          {claiming ? "Sending" : "Get test USDC"}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button size="sm" variant="outline" className="num" />}>
          {balances.usdc == null ? "Reading" : `${usdc(balances.usdc.toString())} USDC`}
          <span className="text-muted-foreground">{short(key)}</span>
          <ChevronDown className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="num">{short(key, 6)}</DropdownMenuLabel>
            <div className="grid grid-cols-2 gap-y-1 px-2 pb-2 text-sm">
              <span className="text-muted-foreground">Test USDC</span>
              <span className="num text-right">{balances.usdc == null ? "\u2014" : usdc(balances.usdc.toString())}</span>
              <span className="text-muted-foreground">SOL</span>
              <span className="num text-right">{balances.sol == null ? "\u2014" : balances.sol.toFixed(3)}</span>
              <span className="text-muted-foreground">Pool shares</span>
              <span className="num text-right">{balances.lp == null ? "\u2014" : usdc(balances.lp.toString())}</span>
            </div>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={faucet} disabled={claiming}>
            <Droplet className="size-4" /> Get test USDC
          </DropdownMenuItem>
          <DropdownMenuItem closeOnClick={false} onClick={() => { void navigator.clipboard.writeText(key); toast.add({ title: "Address copied" }); }}>
            <Copy className="size-4" /> Copy address
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => window.open(explorerAddr(key), "_blank")}>
            <ExternalLink className="size-4" /> View on explorer
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => void disconnect()}>
            <LogOut className="size-4" /> Disconnect {wallet?.adapter.name}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}