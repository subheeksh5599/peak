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

## Market size

Each figure below was read on the linked page on 8 December 2026. The README, pitch and submission use only these.

| Figure | Value | Source |
|---|---|---|
| Steam's concurrent-user record (SteamDB) | 42,318,602 online, 22 March 2026 at 14:20 UTC | TechPowerUp, "Steam Breaks Concurrent Player Count Record Yet Again": https://www.techpowerup.com/347682/steam-breaks-concurrent-player-count-record-yet-again |
| Of those, in a game at that moment (SteamDB) | 13,731,783 | same page |
| Players worldwide, all platforms (Newzoo's 2025 estimate) | 3.6 billion (+4.4% a year); PC 936 million | GamesIndustry.biz, "Newzoo: Global games market forecast to reach $188.8bn in 2025": https://www.gamesindustry.biz/newzoo-global-games-market-forecast-to-reach-1888bn-in-2025 |
| Global games revenue (Newzoo's 2025 estimate) | $188.8 billion (+3.4% a year); PC $39.9 billion | same page |
| Kalshi + Polymarket trading volume, one month | $24.2 billion in April 2026, up from $1.8 billion a year earlier (citing the WSJ) | Roosevelt Institute, "Since Kalshi's Launch, Ordinary Users Have Lost Half a Billion Dollars": https://rooseveltinstitute.org/blog/since-kalshis-launch-ordinary-users-have-lost-half-a-billion-dollars |
| Kalshi fee revenue since launch | about $1.15 billion, roughly $850 million of it in 2026 (InGame's analysis of Kalshi trade data) | MetaMask, "Kalshi vs Polymarket": https://metamask.com/news/kalshi-vs-polymarket |

The Newzoo figures are the firm's estimate for the 2025 calendar year as reported in that article, not a measured count. The same Roosevelt page quotes a $1 trillion volume projection for 2030; the docs do not use it.

Counter-Strike 2 had 984,950 players when it was listed on devnet (`playersAtListing` in [`deploy/devnet.json`](../deploy/devnet.json)).

## Neighbours

| Product | What it does | The gap |
|---|---|---|
| Parcl (Solana) | Perps on city home-price indices | Real estate only; monthly-moving data |
| Polymarket Steam markets (above) | Dated yes/no on rankings | No perp, no leverage, one-off |
| SteamDB, SteamCharts | Public player-count history | Data only, nothing to trade |

GitHub repository search on 2026-12-07 for `steam player count prediction market`, `steam players perps`, `steam concurrent players trading`, `video game hype market crypto`, `game player count futures`, `steamcharts betting`: 0 results each.

## Not yet confirmed

- That an oracle network's HTTP job can read Steam's API on devnet. Not tried: the keepers read Steam directly ([DESIGN.md](DESIGN.md#10-keeper-sources)).

## First runs against the program (7 December 2026)

Local validator running the same compiled program, with live Steam counts posted by the keepers:

| Step | Result |
|---|---|
| Setup on the live chart | listed Counter-Strike 2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2; refused PUBG (422k, free), ROB RUN, Bongo Cat, Apex Legends, Team Fortress 2, AION 2 as free-and-fakeable, Deadlock as not released |
| Hour 1, 16:15 UTC | each market accepted the lower of two agreeing votes (e.g. Dota 2: Steam live 955,580, Steam chart 954,593 → 954,593) |
| Order placed in hour 1 | refused to fill until hour 2 was in |
| Fill in hour 2 | CS2 2x long at 988,534.56 = index 987,548 × (1 + 99.9 / 100,000); Slay the Spire 2 3x short at 73,479.90 = 73,535 × (1 − 74.9 / 100,000) |
| Close requested in hour 2, settled in hour 3 | trader balance 749.98 → 911.95 test USDC |
| Audit against SteamCharts, hour 2 | gaps 0.67% (Dota 2), 1.59% (CS2), 0.77% (Rust), 6.7% (Wallpaper Engine), 7.1% (Slay the Spire 2) |
| Local validator clock | ran 303 s, later 14 min, behind wall time; votes were refused as `HourInFuture` until the keeper switched to the chain's clock |

Devnet: program `4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F` deployed for 1.07 SOL; the same five games listed; keepers voting since 16:30 UTC. Every address and setup transaction is in [`deploy/devnet.json`](../deploy/devnet.json).

## Devnet markets open (7-8 December 2026)

The first accepted hour on devnet was 16:00 UTC on 7 December (unix hour 499072). With `min_samples` 6 in `deploy/params.devnet.json`, every market had an index once the 21:00 UTC hour was accepted, so all five have been open since about 22:00 UTC. Read from the live API at 02:39 UTC on 8 December (`curl -s https://peak-beta-jade.vercel.app/api/markets`):

| Game | App id | Accepted hours | Last hour | 24h index | Status |
|---|---|---|---|---|---|
| Counter-Strike 2 | 730 | 11 | 473,523 | 790,129 | open |
| Dota 2 | 570 | 11 | 441,973 | 726,745 | open |
| Rust | 252490 | 11 | 65,644 | 93,746 | open |
| Wallpaper Engine | 431960 | 11 | 56,680 | 58,659 | open |
| Slay the Spire 2 | 2868840 | 11 | 63,587 | 58,238 | open |

The index is still a mean of 11 hours, not 24, so it still carries part of the daily cycle (the 02:00 UTC counts above sit well under each index).

## Trades through the console on devnet (7-8 Dec 2026)

Sent from the console at https://peak-beta-jade.vercel.app/app/ by wallet `4q4b8YUVW9sMvstGC7mjJVoVNU3oMW2tLWXmHfbo5gEL`, signed by the Wallet Standard test wallet in `app/e2e/wallet-flow.mjs`. Each transaction was re-read with `getTransaction` on devnet: all have `err: null`, and the instruction is the one the program logged.

| Time (UTC) | Action | Program instruction | Transaction |
|---|---|---|---|
| 7 Dec 19:46:39 | Pool: deposit 250 test USDC | `DepositLiquidity` | [`48D4T9pu…pCaA68a`](https://explorer.solana.com/tx/48D4T9puo8e57Rj1DMeUyT5a6BidKuFaT3vPwpNEqL5iWpvauGbcCYpbCnMZykFkSBjjv8GPfuifgMYGoCpaA68a?cluster=devnet) |
| 7 Dec 19:46:55 | Pool: withdraw 50 shares | `WithdrawLiquidity` | [`4ZYz7Kg8…V7GegPny`](https://explorer.solana.com/tx/4ZYz7Kg8dViSb6ooyGsq6dwdaaQ36KDg4y7V7ENiZyuKeGv3o9afVEGGKKPjQrBq57J3aNu94cVkUdgWV4GegPny?cluster=devnet) |
| 8 Dec 02:36:48 | Counter-Strike 2: long, 100 test USDC at 2x | `OpenPosition` | [`mVJEvAvq…zW96A`](https://explorer.solana.com/tx/mVJEvAvqARpXR4Vu4pqwFjf3vT3jSCyAn6W7nHJm5RT9QYGkwGfWwBc5h6rQovjXrumfbjMvqojYSf5HQtzW96A?cluster=devnet) |
| 8 Dec 02:36:58 | Slay the Spire 2: short, 50 test USDC at 3x | `OpenPosition` | [`44oXUeRP…YyUa91Fs`](https://explorer.solana.com/tx/44oXUeRPcBxLUKGpbp5YgEP3nHUTEtNXMPTK5EfVAtUhK3XCGKVZS9Tb3wP9Rhvr2UGCuRNuEz6CT8M7YyUa91Fs?cluster=devnet) |
| 8 Dec 02:37:11 | Dota 2: long, 20 test USDC at 1x | `OpenPosition` | [`3wUkhbtM…HccusUuad`](https://explorer.solana.com/tx/3wUkhbtMwjZL2Fx5jWgKUYuA4exrAbggaWBasH5btUfK6puqLqQWeLjt36yxNb5yVNtxKY8zzwffXs8HccusUuad?cluster=devnet) |
| 8 Dec 02:37:40 | Dota 2 order cancelled before it filled | `CancelOrder` | [`4GcCYRp1…uJh9ZoSe`](https://explorer.solana.com/tx/4GcCYRp1XrQUvNKuQRVL1SBe7Q4aZMeUiKv5CfqG9Q64WCrhYkarAhccbfmcyqY7sM3CViKmbekLNyUSuJh9ZoSe?cluster=devnet) |
| 8 Dec 03:03:26 | Keeper fills the Slay the Spire 2 short at the 03:00 index: entry 59,426.44 (index 59,471, the crowding premium gives a short a slightly lower price) | `FillPosition` | [`4GQMvhAJ…29Red3wE`](https://explorer.solana.com/tx/4GQMvhAJEQtufPvgDkJDssA6r9u6jzCvtqZkUoN6icGpKS8Tz6SyW6vTuRT83jdDaQG7i1D5mhLa7udY29Red3wE?cluster=devnet) |
| 8 Dec 03:03:27 | Keeper fills the Counter-Strike 2 long at the 03:00 index: entry 763,952.43 (index 763,190 plus the premium) | `FillPosition` | [`3MXpSG1A…7zbc9d5e`](https://explorer.solana.com/tx/3MXpSG1AKKJVU4hjmG9G1CcvERYeLZGAYHqwNR77cpGxaXckQSyWwdRzfLBKacFZ7y9RC3Ltbm63w4S7zbc9d5e?cluster=devnet) |
| 8 Dec 03:07 | Positions page: Close on Counter-Strike 2 | `ClosePosition` | [`2srnEedv…wUCABsFH`](https://explorer.solana.com/tx/2srnEedvzyHxjbx3wPtUKr7Yc5jLMN5uDGnecAsJ9yM614ycEP9tCK2RWGXigfWMRG5pyvcLToQpfLCZwUCABsFH?cluster=devnet) |
| 8 Dec 03:07 | Positions page: Close on Slay the Spire 2 | `ClosePosition` | [`5UowTykf…NEAbe6zh`](https://explorer.solana.com/tx/5UowTykf89zjm7rLxakUKFDbcr2oyhfdtQhyVeQSVngVDieaTS3UmGnzRc5t1ZP742JHKutukdpoatEtNEAbe6zh?cluster=devnet) |
| 8 Dec 04:04:38 | Keeper settles the Slay the Spire 2 short at the 04:00 index (60,645, up from 59,471): pays 46.928169 back on 49.95 posted | `SettlePosition` | [`2k7jouoF…gYUD5Foa`](https://explorer.solana.com/tx/2k7jouoFn2LLeoZbPbtW8JCrmNPoozULroV6K47Ev8utVZrx83sbCyj4EdoKZGqMruDsv5y3UrNuVGsVgYUD5Foa?cluster=devnet) |
| 8 Dec 04:04:40 | Keeper settles the Counter-Strike 2 long at the 04:00 index (739,107, down from 763,190): pays 93.208930 back on 99.90 posted | `SettlePosition` | [`61rCLd2v…tVmHfvxr`](https://explorer.solana.com/tx/61rCLd2vULZrJ9Bu4btBgjeRZViYcDWbYZRBDcQfyn1HJ4jzvNPbQWiEDJTVKnupqmgBaA1UVfcZGB2WtVmHfvxr?cluster=devnet) |

The wallet held 649.98 test USDC with both positions open and 790.117099 after both settlements. Both bets lost: Counter-Strike 2's 24-hour average fell 3.2% and Slay the Spire 2's rose 2.0%. The payouts are read from each settlement's token balance change on chain. A second wallet (`EygDkCJC…TpM`) also had a Counter-Strike 2 long filled in the 03:00 pass (tx [`4fV23Ctt…bLaLc`](https://explorer.solana.com/tx/4fV23CttseqTNiTwVECfdB3dd6h5AQvpV8tasEMEfgZ5RM5isxoCivpDb385p1ihCQ1GkUHTfErwGHqdgPLDbaLc?cluster=devnet)); it is not one of my keys.

The two orders placed in the 02:00 UTC hour fill at the first index posted for 03:00 UTC; the pool page at 02:40 UTC showed their 149.85 of collateral (99.9 + 49.95 after the 0.1% open fee) and 349.65 set aside for the most they can win (199.8 + 149.85).

## Eight markets (8 December 2026)

Setup listed three more games at 05:00 UTC on 8 December, after they passed the listing rule on that morning's chart: Call of Duty (1938090, 67,384 players at listing), Cyberpunk 2077 (1091500, 52,354) and Grand Theft Auto V Enhanced (3240220, 51,351). All three are paid games. Their listing transactions are in [`deploy/devnet.json`](../deploy/devnet.json). Setup refused dozens of other games on the same chart as too small, or as free and fakeable.

Read at 05:07 UTC (`curl -s https://peak-beta-jade.vercel.app/api/markets`):

| Game | App id | Accepted hours | Last hour | 24h index | Status |
|---|---|---|---|---|---|
| Counter-Strike 2 | 730 | 14 | 469,342 | 719,838 | open |
| Dota 2 | 570 | 14 | 439,614 | 663,324 | open |
| Rust | 252490 | 14 | 57,285 | 86,521 | open |
| Wallpaper Engine | 431960 | 14 | 68,974 | 59,843 | open |
| Slay the Spire 2 | 2868840 | 14 | 77,907 | 61,878 | open |
| Call of Duty | 1938090 | 1 | 65,333 | none yet | warming up: 1/6 hours |
| Cyberpunk 2077 | 1091500 | 1 | 51,641 | none yet | paused for a Steam event (70% discount) |
| Grand Theft Auto V Enhanced | 3240220 | 1 | 51,429 | none yet | paused for a Steam event (50% discount) |
