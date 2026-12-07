// Reads player counts from the two public sources PEAK uses.
//   1. Steam's own Web API: the live count for one app, and the top-100 chart.
//   2. SteamCharts: the hourly history Steam's API does not keep, used to seed
//      the 24-hour window and to cross-check the live reading.
// Every function returns what the source said, with the time it was read.
// Nothing here invents, pads or caches a value.

const STEAM_API = "https://api.steampowered.com";
const STEAM_STORE = "https://store.steampowered.com/api";
const STEAMCHARTS = "https://steamcharts.com";

// A source that stops answering must not stall the keeper's hourly pass.
const FETCH_TIMEOUT_MS = 15_000;

async function getJson(url) {
  const res = await fetch(url, {
    headers: { "user-agent": "peak-keeper/0.1 (+https://github.com/subheeksh5599/peak)" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.json();
}

/** Live concurrent players for one app, straight from Steam. */
export async function currentPlayers(appId) {
  const url = `${STEAM_API}/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${appId}`;
  const body = await getJson(url);
  const r = body?.response;
  if (!r || r.result !== 1 || !Number.isInteger(r.player_count)) {
    throw new Error(`Steam returned no count for app ${appId}: ${JSON.stringify(body)}`);
  }
  return { appId, players: r.player_count, readAt: Date.now(), source: url };
}

/** Steam's top-100 chart by concurrent players in game. */
export async function topChart() {
  const url = `${STEAM_API}/ISteamChartsService/GetGamesByConcurrentPlayers/v1/`;
  const body = await getJson(url);
  const ranks = body?.response?.ranks;
  if (!Array.isArray(ranks) || ranks.length === 0) throw new Error("Steam chart came back empty");
  return {
    readAt: Date.now(),
    source: url,
    ranks: ranks.map((x) => ({ rank: x.rank, appId: x.appid, players: x.concurrent_in_game, peak: x.peak_in_game })),
  };
}

/** Store facts the listing rules need: name, free-to-play, genres, release date. */
export async function storeFacts(appId) {
  const url = `${STEAM_STORE}/appdetails?appids=${appId}`;
  const body = await getJson(url);
  const entry = body?.[String(appId)];
  if (!entry?.success) throw new Error(`Steam store has no page for app ${appId}`);
  const d = entry.data;
  return {
    appId,
    name: d.name,
    isFree: Boolean(d.is_free),
    genres: (d.genres ?? []).map((g) => g.description),
    released: d.release_date?.date ?? null,
    comingSoon: Boolean(d.release_date?.coming_soon),
  };
}

/**
 * Hourly history from SteamCharts as [{ t, players }], oldest first.
 * The file starts with monthly points from years ago and turns hourly
 * for the recent past, so callers take only the window they need.
 */
export async function history(appId) {
  const url = `${STEAMCHARTS}/app/${appId}/chart-data.json`;
  const body = await getJson(url);
  if (!Array.isArray(body) || body.length === 0) throw new Error(`SteamCharts has no history for app ${appId}`);
  return {
    appId,
    source: url,
    points: body
      .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map(([t, players]) => ({ t, players })),
  };
}
