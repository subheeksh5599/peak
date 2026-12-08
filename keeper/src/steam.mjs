// Reads player counts from the public sources PEAK uses.
//   1. Steam's own Web API: the live count for one app, and the top-100 chart;
//      Steam Community's app hub, which shows its own in-game count.
//   2. SteamCharts: the hourly history Steam's API does not keep, used to seed
//      the 24-hour window and to cross-check the live reading.
// Every function returns what the source said, with the time it was read.
// Nothing here invents, pads or caches a value.

const STEAM_API = "https://api.steampowered.com";
const STEAM_STORE = "https://store.steampowered.com/api";
const STEAMCHARTS = "https://steamcharts.com";
const COMMUNITY = "https://steamcommunity.com";
// The community hub hides mature games (Rust, ...) behind an age check; these
// cookies answer it the way a browser that clicked through would.
const AGE_COOKIE = "wants_mature_content=1; birthtime=631152001; lastagecheckage=1-0-1990";

// A source that stops answering must not stall the keeper's hourly pass.
const FETCH_TIMEOUT_MS = 15_000;

const UA = "peak-keeper/0.1 (+https://github.com/subheeksh5599/peak)";

async function getJson(url) {
  const res = await fetch(url, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  return res.json();
}

/**
 * The "N In-Game" figure on a Steam Community hub page, or null when the page
 * does not show one (age check, no hub, layout change). Pure.
 */
export function parseCommunityInGame(html) {
  const m = String(html).match(/class="apphub_NumInApp">\s*([\d,.\s]+?)\s+In-Game\s*</);
  if (!m) return null;
  const n = Number(m[1].replace(/[,.\s]/g, ""));
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Players in game according to the app's Steam Community hub
 * (steamcommunity.com/app/<id>): a different Steam service, host and cache
 * from the Web API, refreshed on its own schedule. The page carries no
 * timestamp of its own, so the reading is dated when it was fetched.
 */
export async function communityInGame(appId) {
  const url = `${COMMUNITY}/app/${appId}`;
  const get = () => fetch(url, { headers: { "user-agent": UA, cookie: AGE_COOKIE }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  let res = await get();
  if (res.status === 429) {
    // The community site rate-limits per IP; one polite retry, then give up until the next pass.
    await new Promise((r) => setTimeout(r, 5_000));
    res = await get();
  }
  if (!res.ok) throw new Error(`${url} answered HTTP ${res.status}`);
  const players = parseCommunityInGame(await res.text());
  if (players == null) throw new Error(`Steam Community hub shows no in-game count for app ${appId}`);
  return { appId, players, readAt: Date.now(), source: url };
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
/**
 * Store state for several apps at once, from Steam's store browse service:
 * whether each is free, any running discount (with its end time) and any
 * free weekend. These are the events that move a player count by a date
 * that is known before it happens.
 */
export async function storeItems(appIds) {
  const input = {
    ids: appIds.map((appid) => ({ appid })),
    context: { language: 'english', country_code: 'US' },
    data_request: { include_all_purchase_options: true },
  };
  const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=${encodeURIComponent(JSON.stringify(input))}`;
  const body = await getJson(url);
  const items = body?.response?.store_items;
  if (!Array.isArray(items)) throw new Error('Steam store browse service returned no items');
  return new Map(items.filter((i) => i.appid).map((i) => [i.appid, i]));
}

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
