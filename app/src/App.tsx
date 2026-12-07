import { useEffect } from "react";
import { Toaster } from "@/components/ui/toast";
import { Shell } from "@/components/shell";
import { MarketsPage } from "@/pages/markets";
import { MarketPage } from "@/pages/market";
import { PositionsPage } from "@/pages/positions";
import { PoolPage } from "@/pages/pool";
import { KeepersPage } from "@/pages/keepers";
import { startPolling, useApi } from "@/lib/api";
import { match, useRoute, useScrollTop } from "@/lib/router";

function ApiError() {
  const error = useApi((s) => s.error);
  if (!error) return null;
  return <div className="mb-4 rounded-lg border border-loss/30 bg-card px-4 py-3 text-sm text-loss">Could not read the PEAK API: {error}. Showing the last values read.</div>;
}

export function App() {
  const path = useRoute();
  useScrollTop(path);
  useEffect(() => startPolling(), []);
  const markets = useApi((s) => s.markets);

  let title = "Markets";
  let page = <MarketsPage />;
  const m = match("/market/:appId", path);
  if (m) {
    const appId = Number(m.appId);
    title = markets?.find((x) => x.appId === appId)?.name ?? "Market";
    page = <MarketPage appId={appId} />;
  } else if (path === "/positions") {
    title = "Positions";
    page = <PositionsPage />;
  } else if (path === "/pool") {
    title = "Pool";
    page = <PoolPage />;
  } else if (path === "/keepers") {
    title = "Keepers";
    page = <KeepersPage />;
  }

  return (
    <Toaster>
      <Shell path={path} title={title}>
        <ApiError />
        {page}
      </Shell>
    </Toaster>
  );
}
