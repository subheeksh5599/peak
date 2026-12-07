# Evidence

Every figure in the README and pitch, with where it was read. This is the one file that names existing products, on purpose: a "nobody has built this" claim is only worth something with the neighbours on the record.

## Live data (re-run `experiments/measure.mjs` to reproduce; values move every hour)

Read 2026-12-07 15:18 UTC from Steam's top-100 chart (`ISteamChartsService/GetGamesByConcurrentPlayers`), Steam store pages (`store.steampowered.com/api/appdetails`) and SteamCharts hourly history (`steamcharts.com/app/<id>/chart-data.json`). Listing thresholds for the run: 50,000 players, 500,000 for free games; index window 24 h, at least 20 samples.

| Game | Players then | 24h index | Spot swing in the day | Worst 1h index move, 30 days |
|---|---|---|---|---|
| Counter-Strike 2 | 1,069,335 | 763,120 | 162.6% | 3.28% |
| Dota 2 | 954,744 | 740,907 | 106.5% | 2.74% |
| PUBG: BATTLEGROUNDS | 646,465 | 328,040 | 800.7% | 9.21% |
| Slay the Spire 2 | 110,280 | 74,886 | 112.2% | 7.77% |
| Rust | 106,600 | 87,455 | 127.1% | 4.72% |
| Grand Theft Auto V Enhanced | 94,354 | 66,286 | 144.3% | 4.08% |
| Call of Duty | 82,495 | 79,041 | 95.6% | 2.80% |
| Red Dead Redemption 2 | 78,911 | 65,906 | 126.2% | 3.51% |
| Cyberpunk 2077 | 73,026 | 67,917 | 114.9% | 3.49% |
| Phantom Blade Zero | 71,579 | 34,993 | 503.4% | 8.22% |
| Stardew Valley | 60,213 | 45,170 | 92.7% | 3.37% |
| Dead by Daylight | 50,657 | 43,640 | 117.2% | 4.27% |

Refused by the listing rule on the same run: ROB RUN, Bongo Cat, Apex Legends, Team Fortress 2, AION 2, Delta Force, War Thunder, TBH: Task Bar Hero, Warframe, VRChat (free and under 500,000); Deadlock (not released); Football Manager 27, Overwatch, Rainbow Six Siege, Probably Stolen (under 50,000). Wallpaper Engine passed the rule and is software, not a game: listing stays a manual admin step for that reason.

Steam's live count and SteamCharts' latest hour agreed for Counter-Strike 2 in `keeper/test/live.test.mjs` (gap under 25%, history under 3 hours old).

## Bots on the chart

- Polygon, "Idle clicker TBH: Task Bar Hero is probably at the top of Steam's charts because of bots": https://www.polygon.com/task-bar-hero-bots-steam-marketplace. Idle games whose items sell on the Steam Community Market climb the chart on farmed accounts; quotes a Banana developer calling it a "legal 'Infinite money glitch'".
- Eurogamer, "Bongo Cat cracks bot problem…": https://www.eurogamer.net/bongo-cat-cracks-bot-problem-as-inspired-multiplayer-mode-arrives-and-creator-takes-new-idea-to-gamescom. Roughly half of Bongo Cat's ~150,000 daily concurrents were bots; the count fell to ~80,000 when they were removed.
- gamepressure.com on Banana: https://www.gamepressure.com/newsroom/bongo-cat-now-has-more-players-than-banana-clicker-but-the-realit/z97d86. "By mid-2024, it was reported that only about a third of the players were actual humans."
- Inven Global: https://www.invenglobal.com/articles/27160/are-steam-concurrent-player-counts-truly-evidence-of-success. Artifact Classic jumped from hundreds to ~10,000 concurrents with no update.

All three idle games named above that were in the 7 Dec top 25 are free to play; the listing rule refuses them.

## People already bet on these numbers

One-off markets on Polymarket (gamma API `public-search`, read 2026-12-07):

| Market | Volume |
|---|---|
| Will Lost Ark be #1 for peak players on Steam on February 25? | $41,805 |
| Will Dota 2 average more Steam players in November than in October? | $2,045 |
| Will PUBG: BATTLEGROUNDS be Top 3 in Peak Players on Steam on November 22, 5PM ET? | $1,140 |

These are dated yes/no questions that close and disappear. None is a position you can hold, lever or exit at a price.

## Neighbours

| Product | What it does | The gap |
|---|---|---|
| Parcl (Solana) | Perps on city home-price indices | Real estate only; monthly-moving data |
| Polymarket Steam markets (above) | Dated yes/no on rankings | No perp, no leverage, one-off |
| SteamDB, SteamCharts | Public player-count history | Data only, nothing to trade |

GitHub repository search on 2026-12-07 for `steam player count prediction market`, `steam players perps`, `steam concurrent players trading`, `video game hype market crypto`, `game player count futures`, `steamcharts betting`: 0 results each.

## Not yet confirmed

- That an oracle network's HTTP job can read Steam's API on devnet. Day-one check 3 in [DESIGN.md](DESIGN.md#9-day-one-checks).
