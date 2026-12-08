# PEAK design

How a market on a player count works, where each rule is enforced, and what is still a **day-one check**.

## 1. The index

| Step | What happens | Where |
|---|---|---|
| Read | Each keeper reads its own Steam service inside the hour it votes for (§10) | `keeper/src/steam.mjs`, `keeper/src/sources.mjs` |
| Vote | Each keeper signs `post_sample(hour, players)` for the hour the chain is in (§11); up to five keeper keys, each votes once, in an order that rotates every hour | `programs/peak/src/lib.rs` `post_sample` |
| Quorum | The hour counts once `quorum` votes sit within `vote_tolerance_bps` of the median; the median is the sample (2 of 3 within 10% on devnet, 5% in the rule tests). The quorum is the cross-check: two separate Steam services have to agree | `quorum_value` |
| Audit | After the hour closes, the keeper writes one `audit` line comparing the accepted count with SteamCharts' own point for that hour | `keeper/src/sources.mjs` `audit` |
| Breaker | A sample more than `max_jump_bps` away from the last accepted one is **held**. The next hour accepts it if it confirms the held value or comes back near the old one. Trading is refused while a sample is held | `breaker` (same rule in Rust and JS) |
| Index | The mean of the last 24 accepted hourly samples, recomputed on chain on every accepted sample; refused until `min_samples` exist | `post_sample` |
| Drift target | The index × (last `trend_hours` samples ÷ the same hours a day earlier), within ±`max_trend_bps`; equals the index until a day of history exists. Kept for 48 hours in a ring | `Market::project` |
| Freshness | Opening, closing and liquidating all refuse an index older than `max_staleness_secs` | `Market::require_fresh` |

**Why a 24-hour mean and not the live count.** Every game swings with its players' day. Measured on 7 Dec 2026 (`experiments/measure.mjs`): a spot reading of Counter-Strike 2 moved 162.6% between its low and high hour of the day, PUBG 800.7%. A perp on the spot number would pay whoever trades the clock. The 24-hour mean cancels the cycle; its worst one-hour move over the last 30 days ranged from 2.64% to 9.21% across the listed games.

**Why hourly.** SteamCharts keeps hourly points, so every on-chain sample has a second public record to check it against after the fact.

## 2. Listing rule

A game is listable when it is released, has at least `PEAK_MIN_PLAYERS` players, and, if it is free to play, at least `PEAK_MIN_PLAYERS_FREE`.

Free games are where idle accounts live. Games whose idle rewards sell on the Steam market have sat in Steam's top 10 with most of their count made of bots (sources in [EVIDENCE.md](EVIDENCE.md#bots-on-the-chart)). A free account costs nothing, so a free game needs an audience so large that faking a meaningful share of it is impractical. A paid game makes every fake player cost a copy. On the 7 Dec chart the rule refused the three idle games in the top 25 (ROB RUN, Bongo Cat, TBH: Task Bar Hero) and also some real free games (Apex Legends, Team Fortress 2, Warframe). That cost is accepted on purpose.

Markets are listed by the admin, one per game (`list_market`), after the keeper's checks pass.

## 3. Positions

| Rule | Parameter | Enforced in |
|---|---|---|
| Collateral is USDC (a devnet test mint for now) | `collateral_mint` | `init_config` |
| Size = (collateral − open fee) × leverage | `open_fee_bps`, `max_leverage_bps` | `open_position` |
| An order fills at the first index posted after the hour it was placed in; so does a close | — | `fill_position`, `settle_position` (`WaitForNextHour`) |
| Fill price = index × (1 + average skew during the trade / `skew_scale`), premium capped at `max_premium_bps` | `skew_scale`, `max_premium_bps` | `fill_price` |
| Profit = size × (exit price / entry price − 1), long or short, minus drift funding | — | `value` |
| Open interest per market ≤ index × `oi_per_player` (pending orders count) | `oi_per_player` | `open_position` (`MarketFull`) |
| An unfilled order can be cancelled (collateral back, fee kept) and cannot be liquidated | — | `cancel_order`, `liquidate` |
| Liquidation marks at the index plus the current skew premium, without waiting | — | `liquidate` |
| Profit is capped at `max_profit_bps` of size | `max_profit_bps` | `value` |
| The pool must have that cap free before a position opens | — | `open_position` (`PoolTooSmall`) |
| Any number of positions per owner and market, keyed by an id | PDA seeds | `OpenPosition` |
| No new position or fill while a keeper quorum votes an event pause; exits are never paused | `MAX_PAUSE_HOURS` | `open_position`, `fill_position` (`EventPause`), §6b |

### Why fills wait and why there is a premium

The player count is public, and the 24-hour mean moves slowly and partly predictably: the next hourly sample replaces the one from 24 hours ago, and the current count is visible. If trades filled at the index on screen, anyone could buy just before a rise they can already compute, or before a Steam sale everyone knows is coming, and the pool would pay for it.

- **Next-hour fills** remove the one-hour peek: the price is set by a sample nobody had seen when they clicked.
- **The skew premium** is what turns the index into a market price. When everyone wants to be long, longs fill above the index and shorts sell above it, so an expected move is priced in before it happens. Skew is measured in collateral units; `skew_scale` is the long-minus-short at which the premium would reach 100%.
- **Drift funding** handles what next-hour fills cannot. Over several hours the mean keeps moving toward the current count as yesterday's hours drop out, and anyone can see that coming. So the program keeps a drift target (§1) and, while it is above the index, longs pay shorts `(target − index) / index` per `drift_hours`; below, shorts pay longs. A long who only rides a visible rise pays roughly what the rise brings (test `riding_a_trend_anyone_can_see_earns_about_nothing`: plain-mean gain 2.457 USDC, actual −0.041).
- **Measured on real data** (`experiments/drift.mjs`, a month of hourly history for 15 games): the best chart-reading strategy went from +4.58% per trade to +0.33%, below the 0.2% round-trip fee plus premium. Worst cell, any look-back and hold: 458 → 73 bps (a contrarian holding 24 hours). `trend_hours` 3 and `drift_hours` 24 were chosen on the first half of the month and checked on the second.
- **Tried and dropped:** filling at the projected price instead of the mean. Short trends fade, so it over-shot: −5.9% per trade against the trend at a 24-hour hold.

## 4. The pool

Liquidity providers deposit USDC and receive LP tokens. The pool is the other side of every trade.

- **Pool value** = vault balance − traders' collateral − what open positions are winning right now at each market's mark (or + what they are losing), including drift funding owed. Clamped to the reserve on one side and traders' collateral on the other. Every listed market must be passed in, once each (`MarketsMissing`, `BadMarketAccount`), so none can be left out to flatter the price.
- LP shares mint and burn at that value, so nobody can join just after an open gain or leave just ahead of an open loss.
- **Free liquidity** = pool value − the profit cap reserved for every open position.
- LPs withdraw only from free liquidity (`LiquidityReserved`). That is what makes the pool always able to pay a winner in full.
- Earnings: open fees, funding, and the losses of losing traders.

## 5. Funding

**Skew funding.** The side with more open interest pays the pool, per second, a rate of `funding_bps_per_day × |long − short| / (long + short)`. Balanced books pay nothing; a book with everyone on one side pays the full rate. The pool is paid for carrying the imbalance, and the rate pushes new traders toward the lighter side. Accrued lazily on every sample, open, close and liquidation (`Market::accrue_funding`).

**Drift funding.** Longs pay shorts (or the reverse) for the predictable move of the mean, as in §3. It passes between traders; when the book is one-sided the pool is the other side and pays or receives it. Accrued in the same function.

## 6. Liquidation

Anyone may call `liquidate` on a position whose equity (collateral + capped profit − funding owed) is under `maintenance_bps` of its size. The caller earns `liquidation_fee_bps` of size (never more than the equity left); **the trader gets back whatever equity remains**, and the position account's rent returns to the trader.

## 6b. Event pause

Some jumps in a player count are on a calendar. A free weekend, a deep sale or a paid game turning free-to-play all bring players in on a date Steam shows in advance, while the 24-hour index only catches up over the next day. If new positions stayed open, anyone could go long the moment the store showed the sale, and the pool (the LPs) would pay for a move that was public before the trade.

**The guard account.** Each market has a `Guard` PDA (seeds `"guard"`, app id) created by `init_guard`, which anyone may pay for; the keeper creates missing ones each pass. It holds one number per keeper: the clock hour until which that keeper wants new positions paused, 0 for no pause.

**The vote.** `post_event(until_hour)` sets the calling keeper's slot. Only configured keeper keys can call it (`NotKeeper`). `until_hour` must be after the current chain hour and at most `MAX_PAUSE_HOURS` (14 days) ahead, or 0 to withdraw (`BadPause`).

**The quorum-th largest vote.** The pause holds until `paused_until`: sort the keepers' votes from largest to smallest and take the `quorum`-th one (the 2nd of 3 on devnet). One keeper alone can neither start a pause (its high vote is only the largest) nor keep one going after the others' votes run out or are withdrawn. `open_position` and `fill_position` refuse with `EventPause` while the chain hour is before `paused_until`.

**Exits never pause.** `close_position`, `settle_position`, `liquidate` and `cancel_order` do not read the guard. A trader who was in before the sale can always get out, an unfilled order can be cancelled for its collateral, and an unhealthy position can still be liquidated. A pending order placed before the pause waits: it fills at the index of the first crank after the pause ends, or its owner cancels it.

**What the keeper votes on** (`keeper/src/events.mjs`, `eventPass` in `keeper/src/run.mjs`). Every pass, the keeper reads Steam's store browse service (`IStoreBrowseService/GetItems`) for every listed game and asks for a pause when it sees:

| Store event | Paused until |
|---|---|
| A free weekend that has not ended | a day after it ends |
| A discount of at least `PEAK_EVENT_DISCOUNT_PCT` (50 on devnet) | a day after the discount ends (if Steam gives no end date, the longest the program allows) |
| A game that was paid at listing now showing as free | 14 days |

**Why the +24h tail.** The index is a 24-hour mean. When an event ends, its hours are still inside the window for another day, so the index is still moving toward the post-event count in a direction anyone can predict. The pause holds until those hours have rolled out.

**A keeper only raises its own vote.** `needsPauseVote` posts only when the new end hour is later than the keeper's current vote. When a sale ends early and the store stops showing it, the keeper does not withdraw: the old vote runs out on its own hour, so the sale's 24-hour tail is never cut short.

**Why 14 days.** A cap bounds what two keeper keys can do: they can stop new positions on a market for two weeks at a time, never block exits, and every vote is a public event (`EventVoted`).

**Tests.** `one_keeper_alone_cannot_pause_a_market`, `a_quorum_pauses_new_positions_around_a_steam_event`, `a_pause_holds_back_fills_but_never_exits`, `a_pause_ends_on_its_hour_or_when_a_keeper_withdraws`, `only_keepers_pause_and_never_for_more_than_two_weeks` in `programs/peak/tests/rules.rs`; the store rule in `keeper/test/events.test.mjs` (9 tests). First live use: Cyberpunk 2077 at 70% off and GTA V Enhanced at 50% off on 8 Dec 2026 ([EVIDENCE.md](EVIDENCE.md#event-pause-on-devnet-8-dec-2026)).

**What it does not catch.** A publisher knows its own sale, free weekend or update date before the store shows it. That cannot be seen from outside; the open-interest cap is what bounds it. And all three keepers read the same store endpoint for events, so the event quorum is three keys on one source, unlike the player counts.

## 7. Who controls what

| Party | Can | Cannot |
|---|---|---|
| Admin | list markets; set parameters once at `init_config` | move the vault; change a live position |
| Keeper | vote one sample per hour per market; vote an event pause on a market | vote twice, post an older hour, a future hour, a zero, or skip the breaker; move the index alone; pause a market alone, for more than 14 days, or pause any exit; touch funds |
| LP | deposit; withdraw free liquidity | withdraw what open positions could still win |
| Trader | place, cancel, close own orders | touch someone else's |
| Anyone | fill a pending order or settle a close once the next hour is in | choose the price: it comes from the posted index and the open interest |
| Anyone | liquidate an unhealthy position | liquidate a healthy one (`Healthy`) |

The keepers are the trust point. One keeper cannot move the index: an hour needs a quorum that agrees, and the median counts (tests `one_keeper_alone_cannot_move_the_index`, `a_lying_keeper_is_outvoted_by_the_median`). Every vote is an event with the keeper, hour and count, and SteamCharts holds an independent hourly record anyone can compare against. **Day-one check:** keys held by independent operators; until then the quorum is code, not separate people. What anyone can do meanwhile is check the keepers' output without trusting them: `npm run verify` (`scripts/verify.mjs`, no key) rebuilds each index from the samples stored on chain and compares every hour with SteamCharts.

## 8. Threats

| Threat | Answer |
|---|---|
| Bots inflate a game's count | Listing rule (§2) + breaker (§1) + 24h mean: a farm must run for a day to move the index fully |
| Trading the daily cycle | 24h mean (§1), test `rolling index cancels a daily cycle` |
| Buying just before a predictable sample | next-hour fills (§3), test `an_order_fills_at_the_next_hours_price_not_the_one_the_trader_saw` |
| Piling in before a known sale or patch | skew premium (§3), test `joining_the_crowded_side_costs_more_than_joining_first` |
| Trading a free weekend or sale the store already shows | event pause (§6b): new positions and fills refused while a keeper quorum votes a pause; tests `a_quorum_pauses_new_positions_around_a_steam_event`, `a_pause_holds_back_fills_but_never_exits` |
| Keeper posts a wrong number | Quorum and median (§1), breaker, public hourly record, cross-check before posting |
| Riding a rise everyone can see coming | drift funding (§3, §5), test `riding_a_trend_anyone_can_see_earns_about_nothing`, replay `experiments/drift.mjs` |
| Faking players to move a big position | open interest capped at `oi_per_player` per player (§3), test `open_interest_is_capped_by_the_player_count` |
| Steam API outage | No sample posted; the index goes stale and trading stops (`IndexStale`) rather than trading on old data |
| The chain's clock trails wall time | The keeper votes for the hour the chain is in (§11) |
| Pool cannot pay a winner | Profit cap reserved per position; LP withdrawals limited to free liquidity |
| LP withdraws ahead of known losses | Pool marked to market (§4), test `an_lp_cannot_leave_ahead_of_a_loss_the_pool_already_carries` |
| Game is delisted or dies | Index falls toward zero; shorts profit up to the cap |

## 9. Day-one checks

1. ✅ Program builds and its 32 rules pass in a local SVM test suite.
2. ✅ Drift funding checked against a month of real data for 15 games (`experiments/drift.mjs`).
3. ✅ Program deployed to devnet; keepers live since 7 Dec 2026 16:30 UTC.
4. ✅ The first five devnet markets reached a ready index (6 accepted hours) and have been open since about 22:00 UTC on 7 Dec; three more (Call of Duty, Cyberpunk 2077, GTA V Enhanced) were listed at 05:00 UTC on 8 Dec and are warming up. Orders were placed and cancelled from the console ([EVIDENCE.md](EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026)); the keeper filled two of them at 03:03 UTC and settled their closes at 04:04 UTC on 8 Dec.
5. ✅ Event pause live on devnet: the program upgrade at 04:58 UTC on 8 Dec, then Cyberpunk 2077 (70% off) and GTA V Enhanced (50% off) paused by all three keepers at 05:05 UTC ([EVIDENCE.md](EVIDENCE.md#event-pause-on-devnet-8-dec-2026)).
6. ✅ Anyone can check the keepers without a key: `npm run verify` rebuilds every index from the chain's own samples and compares each hour with SteamCharts; at 05:08 UTC on 8 Dec all eight indexes matched ([EVIDENCE.md](EVIDENCE.md#check-the-keepers-yourself-npm-run-verify)).
7. Keeper keys run by independent operators.

## 10. Keeper sources

Each keeper key votes one source. All three read Steam's concurrent-player counter through a different Steam service, with its own host and cache:

| Keeper | Source name in the log | What it reads |
|---|---|---|
| 0 | `steam-live` | Steam Web API `ISteamUserStats/GetNumberOfCurrentPlayers` for the game |
| 1 | `steam-top-chart` | Steam's top-100 chart, `ISteamChartsService/GetGamesByConcurrentPlayers` |
| 2 | `steam-community-hub` | the "N In-Game" figure on the game's Steam Community hub, `steamcommunity.com/app/<id>` |

Rules the keeper follows (`keeper/src/sources.mjs`, `keeper/src/run.mjs`):

- A keeper votes only a reading taken inside the hour it votes for; a missing or zero reading is no vote.
- The program closes an hour on the second agreeing vote, so whoever votes first decides which two sources carry it. `voteOrder` rotates the order by one every hour: each source is in the deciding pair two hours in three, and the third votes when one of the pair is missing or out of tolerance.
- After each vote the keeper re-reads the market. Once the hour is closed, the rest stand down.
- The community hub rate-limits per IP (HTTP 429 seen from the server), so the keeper reads it only when keeper 2 can still vote, and retries once.
- **Keeper 2 changed source.** It used to vote SteamCharts' newest hourly point. That point is usually about 70 minutes old, so keeper 2 almost never had a reading inside the hour and the quorum was always met by keepers 0 and 1. Since commit `2017412` keeper 2 votes the community hub, and SteamCharts is the after-the-hour audit instead.
- **The audit.** Once per closed hour, the keeper writes an `audit` line with the accepted count, SteamCharts' point for that hour and the gap. On restart it seeds the audited hours from the log, so an audit line is never written twice.
- **The log.** One JSON line per action in `PEAK_LOG_FILE`. On the server it rotates daily and keeps 14 days (`deploy/keeper-vps.sh`, logrotate with `copytruncate`); `keeper/src/logfile.mjs` reads the rotated copies too, so the API's history and audit survive a rotation.

None of the three sources is independent of Steam. They catch a broken endpoint, a parsing bug or a stuck cache, not Steam being wrong; [SECURITY.md](SECURITY.md#the-keepers-data) says the same.

## 11. The chain-clock rule

An hour is a unix hour by the **chain's** clock, never the server's. The program refuses a vote for an hour that has not started on chain (`HourInFuture`) and one more than two hours old, so the keeper reads the current block time (`getBlockTime`) and votes for that hour. This came from a real failure: a local validator ran 303 seconds, later 14 minutes, behind wall time and refused every vote until the keeper switched clocks. Fills and settlements follow the same clock: an order placed in hour H fills at the first sample accepted for an hour after H.

## 12. Read API

`keeper/src/api.mjs`, next to the keeper. It only reads: `GET` only (`405` otherwise), CORS `*`, nothing signs.

| Route | Returns |
|---|---|
| `GET /api/health` | last keeper pass and its age, last vote, last accepted hour; not ok when the pass is older than three ticks |
| `GET /api/config` | program, collateral mint, every risk parameter |
| `GET /api/markets` | every market: index, drift target, mark price, skew, open interest and its cap, status (`warming up: n/m hours`, `open`, `paused` while a jump is held, `paused for a Steam event` with `pausedUntilHour` and `pauseReason`, `stale`) |
| `GET /api/pool` | vault, traders' collateral, reserve, pool value, LP share price |
| `GET /api/positions?owner=<key>` | a wallet's positions with mark, equity, maintenance and liquidation price |
| `GET /api/history?appId=<id>` | accepted hourly counts with the index after each |
| `GET /api/log?limit=N` | the keeper's newest N log lines |
| `GET /api/audit?appId=<id>` | accepted counts against SteamCharts' record |

Money values are strings in base units (6 decimals) so nothing loses precision in JSON; prices are player counts with 6 decimals. Marks, equity and liquidation prices come from `keeper/src/math.mjs`, a line-for-line BigInt port of the program's money math, tested against the program's own results (`keeper/test/math.test.mjs`). Chain reads, including the full positions scan, are cached for `PEAK_API_CACHE_SECS` (20 s) so public traffic cannot get the keeper's RPC rate-limited.

## 13. Faucet

`keeper/src/faucet.mjs` hands out devnet test USDC. It is the only service that writes on a user's request, so it is narrow:

- **Its own key.** The faucet key holds only the test mint's authority (setup hands it over in `faucetAuthorityTx`, `deploy/devnet.json`) and some SOL. It is not the admin key and cannot touch the program.
- **Fixed amounts.** `POST /api/faucet {"wallet"}` mints 1,000 test USDC and, when the wallet holds less than 0.02 SOL, sends 0.02 SOL for fees.
- **Limits.** One claim per wallet per 24 hours; 3 claims per address per UTC day (IPv6 counted per /64); 0.5 SOL a day in total, after which test USDC still flows but SOL does not. Claims run one at a time and the queue answers 503 once 20 are waiting. A claim is recorded as soon as the USDC is minted, and the state file is replaced whole, so restarts and crashes do not reset the limits.
- **Proxy IP trust, and its tradeoff.** The faucet listens on 127.0.0.1 and trusts `X-Forwarded-For` only with `PEAK_TRUST_PROXY=1`, reading the last entry (the one the proxy appended). Behind Vercel every request comes from Vercel's egress addresses, so Caddy sets `X-Forwarded-For` from `X-Vercel-Forwarded-For` (which Vercel sets and overwrites) when present, and from the connecting address otherwise. The cost: someone who calls the backend hostname directly can set `X-Vercel-Forwarded-For` themselves and dodge the per-address limit. The per-wallet limit and the daily SOL cap still hold, and the tokens have no value. On mainnet there is no faucet.

## 14. Hosting

| Layer | What runs | Exposed |
|---|---|---|
| Vercel (`web/`, `web/vercel.json`) | the static landing at `/` and the built console at `/app/`; `/app` redirects to `/app/`; hashed assets cached for a year | public: https://peak-beta-jade.vercel.app |
| Vercel rewrite | `/api/*` goes to the backend box, so the browser only ever talks to the Vercel origin | — |
| Caddy on the box (`deploy/Caddyfile.peak`) | `/api/faucet` to 127.0.0.1:8792, every other `/api/*` to 127.0.0.1:8799, client address handling as in §13 | the backend hostname, HTTPS |
| pm2 on the box (`deploy/keeper-vps.sh`) | `peak-keeper`, `peak-api` (127.0.0.1:8799), `peak-faucet` (127.0.0.1:8792) | nothing; API and faucet bind to `PEAK_BIND_HOST=127.0.0.1` |

`scripts/serve.mjs` does the Vercel job for local runs and other hosts: it serves `web/`, refuses paths outside it (403, including sibling directories that share the prefix), answers a malformed escape with 400, and forwards `/api` and `/api/faucet` (`keeper/test/serve.test.mjs`). Deploy commands are in [deploy/README.md](../deploy/README.md).

## 15. Console architecture

`app/` is a Vite + React 19 single-page app with hash routes, served at `/app/`.

- **Reads** come from the read API (§12), refreshed every 30 seconds; nothing in the console computes money values on its own.
- **Writes** go straight from the browser to devnet. `app/src/lib/chain.ts` builds the program instruction with the program's IDL, **simulates** it (`simulateTransaction`, no signature needed), and only if the program accepts it hands the transaction to the wallet to sign and send, then waits for confirmation. A refusal shows the program's own error name and code and costs nothing (`app/src/lib/refusal.ts`, `app/test/refusal.test.mjs`). The backend never sees or relays a trade.
- **Wallets** connect through Wallet Standard via `@solana/wallet-adapter-react` with no adapters listed: Phantom, Solflare, Backpack and any other wallet that registers itself show up.
- **Tested end to end** by `app/e2e/wallet-flow.mjs`: headless Chrome loads the live console with an injected Wallet Standard wallet that holds no key; each signature request crosses to Node, which signs with a local keypair. The deposit, withdraw, orders and cancel in [EVIDENCE.md](EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026) were sent that way.
