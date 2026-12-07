import type { ReactNode } from "react";
import { LineChart, Wallet, Landmark, RadioTower, ArrowLeft } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { WalletButton } from "@/components/wallet";
import { useApi } from "@/lib/api";
import { ago } from "@/lib/format";

const NAV = [
  { href: "#/", label: "Markets", icon: LineChart, match: (p: string) => p === "/" || p.startsWith("/market/") },
  { href: "#/positions", label: "Positions", icon: Wallet, match: (p: string) => p === "/positions" },
  { href: "#/pool", label: "Pool", icon: Landmark, match: (p: string) => p === "/pool" },
  { href: "#/keepers", label: "Keepers", icon: RadioTower, match: (p: string) => p === "/keepers" },
];

function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden="true">
      <rect x="2" y="12" width="5" height="10" rx="1.5" fill="currentColor" />
      <rect x="9.5" y="3" width="5" height="19" rx="1.5" fill="currentColor" />
      <rect x="17" y="8" width="5" height="14" rx="1.5" fill="currentColor" />
    </svg>
  );
}

function KeeperStatus() {
  const health = useApi((s) => s.health);
  if (!health) return <span className="text-muted-foreground">Reading keepers</span>;
  return (
    <span className={health.ok ? "text-muted-foreground" : "text-loss"}>
      {health.ok ? `Keepers ran ${ago(health.lastPass)}` : `Keepers silent since ${ago(health.lastPass)}`}
    </span>
  );
}

export function Shell({ path, title, children }: { path: string; title: string; children: ReactNode }) {
  return (
    <SidebarProvider>
      <Sidebar collapsible="icon">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" render={<a href="/" aria-label="PEAK home page" />}>
                <Mark />
                <span className="text-lg font-medium group-data-[collapsible=icon]:hidden">PEAK</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarMenu className="gap-1">
              {NAV.map((n) => (
                <SidebarMenuItem key={n.href}>
                  <SidebarMenuButton isActive={n.match(path)} tooltip={n.label} render={<a href={n.href} />}>
                    <n.icon className="size-4" />
                    <span>{n.label}</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton render={<a href="/" />} tooltip="Back to site">
                <ArrowLeft className="size-4" />
                <span>Back to site</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <p className="px-2 pb-1 text-xs group-data-[collapsible=icon]:hidden">
            <KeeperStatus />
            <br />
            <span className="text-muted-foreground">Solana devnet, test USDC</span>
          </p>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="bg-background">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background px-4 md:px-6">
          <SidebarTrigger className="-ml-1 size-10 md:size-8" aria-label="Toggle navigation" />
          <h1 className="min-w-0 truncate text-base font-medium">{title}</h1>
          <div className="ml-auto shrink-0">
            <WalletButton />
          </div>
        </header>
        <div className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-6">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}