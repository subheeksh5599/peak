# PEAK: the pitch

Live on Solana devnet: the console at https://peak-beta-jade.vercel.app/app/, the program at [`4yVXJzrZ…ywv4F`](https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet), the code at https://github.com/subheeksh5599/peak. Eight markets are listed: five have been open since about 22:00 UTC on 7 December 2026, and three listed on 8 December are warming up.

## The problem

A game's live player count is the number gaming watches most. It is public, it updates all day, and people already bet on it: prediction markets have listed questions like "Will Lost Ark be #1 for peak players on Steam on February 25?" ($41,805 traded). But those are one-off yes/no tickets. Someone has to list each one, it closes on a date, and you cannot hold a view for as long as you like, add leverage, or get out at a fair price halfway.

Nobody has built a market on the count itself. A GitHub search for six phrasings of the idea returned nothing ([EVIDENCE.md](EVIDENCE.md#neighbours)).

## How big the audience is

Every figure here has its source in [EVIDENCE.md](EVIDENCE.md#market-size).

- Steam set a record of 42,318,602 people online at once on 22 March 2026 (SteamDB), with 13,731,783 of them in a game at that moment.
- Newzoo estimates 3.6 billion people played games in 2025, 936 million of them on PC, and that games took $188.8 billion in revenue.
- The two largest prediction markets traded $24.2 billion between them in April 2026, up from $1.8 billion a year earlier. One of them has taken about $1.15 billion in fees since launch. Those are people paying to bet on public questions, and how many people play a game is a public question that changes every hour.

An illustration, not a forecast: Counter-Strike 2 alone had 984,950 people playing when it was listed on devnet. If 1 in 1,000 of the 13.7 million people in a Steam game at the March record put $20 behind a view, that would be about 13,700 traders and $275,000 of collateral. On devnet each market's open interest is capped at 1 test USDC per player in its index, which put Counter-Strike 2's cap at 719,838 at 05:07 UTC on 8 December.

## Why the raw number cannot be traded as it is

1. **The count swings every day.** Measured on 7 December 2026: Counter-Strike 2's spot count moved 162.6% between its quietest and busiest hour, PUBG's 800.7%. A perp on the raw count pays whoever trades the clock.
2. **The count can be farmed.** Free idle games whose items sell on the Steam market have reached Steam's top 10 with half or more of their count made of bots.
3. **A pool has to be able to pay.** A new release can multiply its audience several times in a week.
4. **Some jumps are on the calendar.** A free weekend or a deep sale brings players in on a date the Steam store shows in advance, while a 24-hour average only catches up over the next day. Whoever trades first takes that move from the pool.

## The mechanism

1. **One market per Steam game**, listed by the admin after the listing rule passes: released, at least 50,000 players, and at least 500,000 if free to play (values from the measured run; each is a parameter).
2. **Three keepers read Steam's count every hour**, each through a different Steam service (the per-game API, the top-100 chart, the Steam Community hub), and vote it on chain. An hour counts once two votes agree within 10%; the median is the sample. SteamCharts' independent hourly record is compared with every accepted hour afterwards.
3. **The program keeps the last 24 accepted hourly samples and quotes their mean.** The daily cycle cancels out; over 30 days the worst one-hour move of that mean was 2.64% to 9.21%.
4. **A jump beyond the breaker is held for an hour.** The next hour confirms it (a launch) or drops it (a glitch, a bot burst). No trading while a sample is held, and none on a stale index.
5. **Traders post USDC and go long or short with leverage.** An order fills at the first index posted after the hour it was placed in, never at the number on screen; closing works the same way.
6. **Every fill pays a premium set by the long-minus-short imbalance**, capped. A move everyone expects is in the price before it happens, which is what makes this a market and not a reading of a public number. Profit = size × (exit price / entry price − 1), capped at the position's size.
7. **The LP pool is the counterparty** and keeps each open position's maximum payout set aside. LPs cannot withdraw it.
8. **The heavier side pays funding to the pool** in proportion to the imbalance.
9. **Anyone can liquidate** a position under maintenance margin for a fee; the trader gets back what is left.
10. **New positions pause around a known Steam event.** Every pass the keepers read Steam's store. On a free weekend, a discount of 50% or more (the devnet setting) or a paid game going free-to-play, each keeper votes a pause until a day after the event ends, at most 14 days ahead. While 2 of 3 votes are in the future the program refuses new positions and fills; closes, settlements, liquidations and cancels never stop. It fired for real on 8 December: Cyberpunk 2077 at 70% off and GTA V Enhanced at 50% off, paused by all three keepers.

## Why Solana

- Hourly samples for many games, per-second funding, and liquidations by anyone only make sense when each transaction costs a fraction of a cent.
- Every money rule (index, breaker, reserve, funding, liquidation) runs inside the program, so the keeper can post a number but cannot move a cent.
- A trader holds the position in their own wallet and can leave at any hour, which a one-off ticket cannot offer.

## Demo beats (on the live console)

1. Markets: eight games with last hour's player count, the 24-hour index and open interest, all read from devnet. Cyberpunk 2077 reads "Paused for a Steam event (70% discount)" with the hour the pause ends; the program refuses any new position on it until then.
2. Counter-Strike 2: the hourly chart with the index line. Go long 2x with test USDC from the faucet button; the ticket says which hour it fills at and where it would be liquidated before you sign.
3. The order sits pending until the keepers post the next hour, then fills at that index plus the premium. Nobody fills at the number they saw.
4. Keepers page: every vote hour by hour, each linked to its transaction, with SteamCharts' number for the same hour beside it.
5. Close the position: it pays out at the next hour's index. The pool page shows what the pool set aside for the most open positions can win.

## Who pays and who earns

| Party | Pays | Earns |
|---|---|---|
| Trader | open fee, skew funding when on the heavier side, drift funding when riding a visible trend | the move in the index, capped at size |
| LP | — | open fees, funding, losing traders' losses |
| Liquidator | the transaction fee | a share of the liquidated size |

## Score against the questions that matter

| Question | Score | Why |
|---|---|---|
| Real user and problem | 7 | Gamers and streamers argue this number daily and already bet on it in one-off form; demand for a perpetual on it is unproven |
| Working end-to-end demo | 8 | Live console on devnet: faucet, orders, cancel, pool deposit and withdraw sent from it; fills come from the hourly keeper loop. A liquidation fired on devnet from the keeper bot (our own two wallets set up the crowd flip) |
| Why it belongs on Solana | 9 | Hourly votes from three keepers, per-second funding, fills and liquidations anyone can crank, each a fraction of a cent, all enforced in the program |
| Execution | 8 | 133 tests across program, keeper, servers and console, CI green, a month-long replay on real data, a live site, a keyless verify script; all keepers are still run by one person |
| **Overall** | **8** | The weak column is demand: the product works, trading volume is not shown |

## Limits

- Three keeper keys and a 2-of-3 quorum, but all run by one person until others join. Anyone can check their output with `npm run verify`, which needs no key.
- All three keeper sources are Steam services; nothing outside Steam measures the number.
- Devnet markets open after 6 hours of counts; mainnet would wait for the full 24.
- Some predictability is left: the best chart-reading strategy makes up to 0.33% a trade before fees (it was 4.58%), and a day-long contrarian up to 0.73%.
- A long, patient bot farm on a large free game can still move the index.
- A publisher knows its own sale or free-weekend date before the store shows it. The pause cannot see that; only the open-interest cap bounds it.
- All three keepers read the same store endpoint for events, so the event quorum is three keys on one source.

## Day-one checks

1. ✅ Program builds and its rules pass in a local Solana VM (32 tests).
2. ✅ Drift funding replayed on a month of real data.
3. ✅ Devnet deploy; keepers live since 7 Dec 2026 16:30 UTC.
4. ✅ All five devnet markets reached a ready index; the console places and cancels orders on devnet, and two positions filled at 03:03 UTC and settled at 04:04 UTC on 8 Dec.
5. ✅ Event pause live on devnet: Cyberpunk 2077 and GTA V Enhanced paused by all three keepers on 8 Dec.
6. ✅ `npm run verify` rebuilds every index from the chain with no key; all eight matched at 05:08 UTC on 8 Dec.
7. Keeper keys run by independent operators.
