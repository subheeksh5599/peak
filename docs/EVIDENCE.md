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

- That an oracle network's HTTP job can read Steam's API on devnet. Tried on 8 Dec 2026 at 09:50 UTC and blocked: the network's public job-simulation gateway did not answer from two networks (a home connection and the keeper server). Its main hostname returned no DNS record and the alternative host accepted no connection. The job itself was the same request keeper 0 makes every hour (Steam's `GetNumberOfCurrentPlayers` for app 730, then the `player_count` field), and Steam answered it directly at the same minute with 611,483. Until a gateway answers, the keepers read Steam directly ([DESIGN.md](DESIGN.md#10-keeper-sources)).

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

## Event pause on devnet (8 Dec 2026)

The program upgrade that adds the per-market guard (`init_guard`, `post_event`, and the guard check on `open_position` and `fill_position`) landed on devnet at 04:58:52 UTC: [`2wURQEvP…EgKxEbYhU`](https://explorer.solana.com/tx/2wURQEvPbEGGnZVr3cvuLq7E2MyVBBt3ujqD8YSCPrwtTsvnQGijcKGoejvXoSyM27oGmg8Ko3m1Pw4HgKxEbYhU?cluster=devnet).

At 05:05 UTC the keeper's store read (`IStoreBrowseService/GetItems`) showed Cyberpunk 2077 at 70% off and Grand Theft Auto V Enhanced at 50% off. Devnet pauses on a discount of 50% or more (`PEAK_EVENT_DISCOUNT_PCT=50`). All three keeper keys voted, and both markets now read "paused for a Steam event". Each transaction below has `err: null` and logs `Instruction: PostEvent` when re-read with `getTransaction`.

| Market | Keeper | Paused until | Transaction |
|---|---|---|---|
| Cyberpunk 2077 | 0 | hour 499177 (12 Dec 01:00 UTC) | [`35D1koi5…FMSUHpMtu`](https://explorer.solana.com/tx/35D1koi575BjTSzZhhqcSEfsgCqWaJRQJT88qa7Ht2UQWJ5XvqMuYGhrWApgHbQTwoNzULiRQ3uBoXsFMSUHpMtu?cluster=devnet) |
| Cyberpunk 2077 | 1 | hour 499177 | [`LkJJjt41…RhK6P5Y`](https://explorer.solana.com/tx/LkJJjt41FAvjaqhf7DdsQfNECd1FxYXNbVHPpFyDtkfJBqSHwEDec7eL7hco6exAcYk2Y2QVNPx7xQsRRhK6P5Y?cluster=devnet) |
| Cyberpunk 2077 | 2 | hour 499177 | [`3eimWnHQ…uyfAC1t`](https://explorer.solana.com/tx/3eimWnHQBwN2Eb9jTYgBK9Y894rWd9bBxfhpnBJL379XP1buU73LF46hSwFBuD8DGCSErmDt9kDtPHEiNuyfAC1t?cluster=devnet) |
| GTA V Enhanced | 0 | hour 499338 (18 Dec 18:00 UTC) | [`4KyTHCxg…edT91hd3`](https://explorer.solana.com/tx/4KyTHCxgapGfVorZRbyM9EdMZseteo946cpi6ASqjEf22ZZPuwgi38irBXSFyLKf9rhBSsxJS97gtbY5edT91hd3?cluster=devnet) |
| GTA V Enhanced | 1 | hour 499338 | [`2VXhdXaE…L9N8dioc`](https://explorer.solana.com/tx/2VXhdXaEZQUSip2d8JxrJEQrmtXQjiN6YNjfCBL7nUSVcgsnp3EcUULmTjMXNX2P5UVkaVnkay4PCkbkL9N8dioc?cluster=devnet) |
| GTA V Enhanced | 2 | hour 499338 | [`omiMfH2e…6n5xaTuk1`](https://explorer.solana.com/tx/omiMfH2eC1WiAFaKaJiWKgGpXoEVayQDa88pwAwWQ8DkVoXBhcUzTqLZ98BqsuuXn2FC72XNddi8TZ6n5xaTuk1?cluster=devnet) |

The pause runs to a day after each discount ends, as Steam's store reports the end date. The API reports it as `pausedUntilHour` and `pauseReason` on each market.

The upgrade did not break the normal path. After it, the console placed and then cancelled an order on Rust (10 test USDC at 1x), with the guard account passed on open:

| Time (UTC) | Action | Program instruction | Transaction |
|---|---|---|---|
| 8 Dec 05:01:54 | Rust: long, 10 test USDC at 1x | `OpenPosition` | [`3yoWzbir…Q94XHcHpc`](https://explorer.solana.com/tx/3yoWzbir9CpFTPwxGux9yVuyxYftZ8Cg3GomUqzk3NShwxwkbFkzCQc36d6uDdvMJZSrrdr9EKdLXJqQ94XHcHpc?cluster=devnet) |
| 8 Dec 05:02:42 | Rust order cancelled | `CancelOrder` | [`4g4d4NGU…HSVyvsEfy4sA`](https://explorer.solana.com/tx/4g4d4NGU9TSC5PvoNJx8sGSG1S5b6NGrfj1ujqiAurZG17yUdwbnRrUn3HMhedS3nZpgo6r2o2H5HSVyvsEfy4sA?cluster=devnet) |
| 8 Dec 05:05:25 | Keeper fills a Counter-Strike 2 order owned by `EygDkCJC7q5xGQEuSEqeSre4v8pTAapNV3TEi6ZRcpTM` | `FillPosition` | [`4jDL5xhG…o9otn4it7`](https://explorer.solana.com/tx/4jDL5xhGHpcus1nVh31tKGDYY1WCHZQo4ZRwoCEFQ1YXM4pbMPDhQg878aR9pQKVTspYEETXW6EkZJYo9otn4it7?cluster=devnet) |

`EygDkCJC…TpM` is not one of my keys (the position account `5DbCDFTf…WWKG3Xc` stores it as owner). That is its second filled order on devnet, after the one in the 03:00 pass above, so people outside the project are trading the devnet markets.

## Liquidation on devnet (8 Dec 2026)

The liquidation rule fired on devnet through the keeper's own bot. Both wallets are ours (`8C4qEEkV…MPP8` and `4q4b8YUV…5gEL`): we set up a crowd that flips, because no outside position had fallen under maintenance margin yet. Nothing was changed in the program or its parameters.

Dota 2 had no other open interest. The mark is the index plus a premium for long-minus-short open interest (100,000 test USDC of skew = 100%, capped at 20%), and a position is liquidated when its equity at the mark is under 10% of its size.

| Time (UTC) | What happened | Transaction |
|---|---|---|
| 09:39 | Wallet `8C4qEEkV…MPP8` places a Dota 2 long, 6,000 test USDC at 3x (5,994 after the fee, size 17,982) | [`3pwxrCWt…aTs5mJrb`](https://explorer.solana.com/tx/3pwxrCWtfXsShbiu6Kvvc9Eq2xiB987zM1oSamCLp1LB6RcF3XvJZPys6FVwtSC3gCMuQHjoARo7zzdQaTs5mJrb?cluster=devnet) |
| 10:01:50 | Keeper fills it at the 10:00 index (612,365) plus the crowding premium: entry 667,422.74 | [`eKqJ9CCc…q7sCZEyR`](https://explorer.solana.com/tx/eKqJ9CCcN5mxWoZjjz41Mx8MdX972R2t2BCxVXiZrp2Bb5c7FSjj33VfNiFg2uMckNEniN3qEQXgL6Gq7sCZEyR?cluster=devnet) |
| 10:05 | Wallet `4q4b8YUV…5gEL` places a Dota 2 short, 15,000 test USDC at 3x (size 44,955) | [`3YZVezqB…b91Qqgxm`](https://explorer.solana.com/tx/3YZVezqBB4Vae1UjYAx8KKBcDTjJyhzi1hBszP1kd7iXF6YCs6me9zuhZJoErGSVFVs8SDP5SMK1mrbEb91Qqgxm?cluster=devnet) |
| 11:03:07 | Keeper fills the short at the 11:00 index (610,021): entry 582,597.51. Skew flips from +17,982 long to −26,973 short, past the 20% cap, so the mark drops to 488,017 (the index minus 20%) | [`3jY3FqRs…BghSeZsS`](https://explorer.solana.com/tx/3jY3FqRsyKeteK9kcCRdqVyYFfipDXVauaC2N4wiM7G24eZwCVMzvhvijvsEugzZGfZzMt1eiowNsRGhBghSeZsS?cluster=devnet) |
| 11:03:08 | Keeper 0 simulates every filled position, finds the long's equity (1,152.71) under maintenance (1,798.20) and sends `Liquidate` | [`FH5zLpQL…vRLCvMyn`](https://explorer.solana.com/tx/FH5zLpQLbvRc1ypSKXXnjmq15Lh4zPScJrihXoFxaPjY8takiyraHfntPicSVDKUc6ACAK3Vsm5qStkvRLCvMyn?cluster=devnet) |

Token balance changes in the liquidation, read from the transaction:

| Account | Change |
|---|---|
| Liquidator, keeper 0 (`24B7p3yC…CGwh`) | +179.82 (1% of the size, the liquidation fee) |
| Trader `8C4qEEkV…MPP8` | +972.89 (what was left of the equity) |
| Program vault | −1,152.71 |

The trader posted 5,994 and got 972.89 back: a crowd moving against a 3x position wiped out most of it within an hour, and the program closed it before the pool could be owed anything. The short was closed afterwards and settles at the next hour's index.

## Check the keepers yourself (`npm run verify`)

`scripts/verify.mjs` needs no key and no server of ours. It reads every market from the chain, rebuilds each index from the hourly samples the program stores, and compares every stored hour with SteamCharts' record for that hour. It exits 1 if any quoted index does not follow from its samples. Run at 05:08 UTC on 8 December:

```
$ SOLANA_RPC_URL=https://api.devnet.solana.com node scripts/verify.mjs
{"appId":570,"quoted":663324,"rebuilt":663324,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0345,"worstGap":0.1618}
{"appId":730,"quoted":719838,"rebuilt":719838,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0302,"worstGap":0.0795}
{"appId":252490,"quoted":86521,"rebuilt":86521,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0246,"worstGap":0.0504}
{"appId":431960,"quoted":59843,"rebuilt":59843,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0272,"worstGap":0.067}
{"appId":1091500,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
{"appId":1938090,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
{"appId":2868840,"quoted":61878,"rebuilt":61878,"indexMatches":true,"hoursOnChain":14,"hoursAudited":13,"meanGap":0.0368,"worstGap":0.1188}
{"appId":3240220,"quoted":0,"rebuilt":0,"indexMatches":true,"hoursOnChain":1,"hoursAudited":0,"meanGap":null,"worstGap":0}
```

All eight quoted indexes match their rebuild (the three new markets quote 0 until they have 6 hours, and so does the rebuild). On the five open markets the mean gap to SteamCharts is 2.5% to 3.7%; the worst single hour is 16.2% (Dota 2 at 00:00 UTC, 561,962 accepted against SteamCharts' 471,015, while the count was falling fast). SteamCharts polls Steam at its own minute in the hour, so a few percent apart is expected when the count is moving. With `--hours` the script prints every hour; for Dota 2 most accepted hours sit above SteamCharts' point, which is what reading a falling evening count a little earlier in the hour looks like, and also what a keeper shading up would look like. That is why the check is public: anyone can watch the sign of the gap over days.
