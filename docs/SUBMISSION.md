# PEAK: submission answers

One section per form field, ready to paste. Every figure here is also in the README or docs/EVIDENCE.md.

## Project name

PEAK

## One-liner

Go long or short on how many people are playing a Steam game: perpetual futures on live player counts, on Solana.

## Description

Every game on Steam shows a public number: how many people are playing it right now. PEAK turns that number into a market. You pick a game, put up test USDC, and go long if you think more people will play it or short if you think they will leave. There is no end date. You hold the position as long as you like, with up to 3x leverage, and close it when you want. A pool of liquidity providers takes the other side of every trade and earns the fees.

It runs on Solana devnet today with eight games: Counter-Strike 2, Dota 2, Rust, Wallpaper Engine and Slay the Spire 2 are open, and Call of Duty, Cyberpunk 2077 and GTA V Enhanced were listed on 8 December and are warming up. Anyone with a Solana wallet can open the site, get test USDC from a button, and trade.

## A user story

Maya is an illustration, not a real user. The numbers are real: they are the devnet trades our own test wallet made through the console on 8 December 2026 ([EVIDENCE](EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026)).

Maya streams Counter-Strike 2 and is sure the crowd is about to grow. At 02:36 UTC she opens PEAK, takes 1,000 test USDC from the faucet button and goes long with 100 at 2x. "Long" means she gains if the 24-hour average of players rises; "2x" means each 1% move counts double. The 0.1% fee leaves 99.90 behind the bet. Her order does not fill at the number on her screen: it fills at 03:03 UTC at 763,952.43, the first average posted after she clicked. She closes at 03:07 and the close pays out at the next hour's average, 739,107. The average fell 3.2%, so she gets 93.21 back.

Her friend Theo thinks the Slay the Spire 2 crowd will fade, so he goes short with 50 at 3x. It fills at 59,426.44. The average rises 2.0% and he gets 46.93 back. Both were wrong, both got out when they chose, and the pool paid each of them exactly what the program computed.

Then Maya sees Cyberpunk 2077 at 70% off on the Steam store and wants to go long on the sale crowd. She can't. The keepers saw the same discount and voted a pause, so the program refuses new positions on Cyberpunk until 01:00 UTC on 12 December, a day after the sale ends. Everyone could see that jump coming, so nobody gets to trade it against the pool. Anyone already holding a position could still close it.

## Problem

A game's player count is the number gaming watches most. It decides whether a launch was a hit, whether a studio's next game gets funded, and whether a streamer's audience follows. People already bet on it: prediction markets have listed questions like "Will Lost Ark be #1 for peak players on Steam on February 25?" ($41,805 traded). But each of those is a one-off yes/no ticket. Someone has to list it, it closes on a date, and you cannot hold a view for as long as you want, add leverage, or get out at a fair price halfway.

The audience is large. Steam set a record of 42,318,602 people online at once on 22 March 2026, with 13,731,783 of them in a game (SteamDB). Newzoo estimates 3.6 billion people played games in 2025 and that games took $188.8 billion. The two largest prediction markets traded $24.2 billion between them in April 2026, and one of them has taken about $1.15 billion in fees since launch. Sources for each figure are in docs/EVIDENCE.md under "Market size". As an illustration only, not a forecast: if 1 in 1,000 of the 13.7 million people in a Steam game at that record put $20 behind a view, that is about 13,700 traders and $275,000 of collateral.

The raw number is also hard to trade honestly. It swings every day as players wake up and go to sleep: on 7 December 2026 Counter-Strike 2's count moved 162.6% between its quietest and busiest hour, PUBG's 800.7%. A market on the raw count would pay whoever trades the clock. And it can be faked: free idle games have reached Steam's top 10 with half or more of their players being bots. Some jumps are even on a calendar: a free weekend or a big sale brings players in on a date the store shows in advance.

## Solution

PEAK is a perpetual market on the count itself. "Perpetual" means the position has no expiry date: you are paid the change in the number while you hold.

- The price is not the live count but the average of the last 24 hourly counts, worked out by the Solana program. The daily up-and-down cancels out: over 30 days the worst one-hour move of that average was 2.64% to 9.21% across the listed games.
- No order fills at the number you see on screen. It fills at the first hourly price posted after you click, so nobody can buy just before an hour they already know.
- If today is running above yesterday, the average is bound to rise. Longs pay shorts for that predictable rise while they hold it ("drift funding"). On a month of real Steam data this cut the best chart-reading strategy from +4.58% per trade to +0.33%, below the fees.
- Joining the side that is already crowded costs a small premium, so an expected move is priced in before it happens.
- A sudden jump of more than 30% in one hour is held until the next hour confirms it. That lets a real launch through and stops a one-hour bot burst. Free games need ten times more players than paid ones before they can be listed, because fake free accounts cost nothing.
- The pool sets aside the most each position can win, so a winner is always paid.
- New positions pause around a Steam event the store already shows: a free weekend, a discount of 50% or more, or a paid game going free-to-play. Each keeper votes a pause until a day after the event ends, at most two weeks ahead, and the program refuses new positions and fills while 2 of 3 votes are in the future. Closing, settling, liquidating and cancelling never pause. On 8 December 2026 it paused Cyberpunk 2077 (70% off) and GTA V Enhanced (50% off).

## Why Solana

- The market needs many small transactions: three keepers vote a count for every game every hour, orders fill at the next hour, and funding accrues by the second. Each of those costs a fraction of a cent on Solana.
- Every rule that touches money runs inside the program: the average, the jump breaker, fills, the pool's reserve, funding and liquidation. The keepers can post a number, but they cannot move funds or decide a price on their own.
- Fills, settlements and liquidations can be triggered by anyone, so trades do not depend on one server staying up.
- Traders sign with their own wallet (Phantom, Solflare, Backpack) and the transaction goes straight to the chain. The website only reads data and hands out test tokens.

## How it works

1. Three keepers each read Steam's player count through a different Steam service: the per-game Web API, Steam's top-100 chart, and the Steam Community hub. Each signs a vote on chain for that hour.
2. The program accepts the hour once two votes agree within 10% and takes their median. One wrong keeper cannot move the price. The order the keepers vote in rotates every hour.
3. After each hour, the keeper compares the accepted count with SteamCharts, a separate public record, and logs the gap. Anyone can see that comparison on the Keepers page.
4. The program keeps the last 24 accepted hours and their average is the market price (the "index").
5. A trader places an order: long or short, collateral, leverage from 1x to 3x. The site simulates the transaction first. If the program would refuse it, the trader sees the program's own reason and nothing is sent. Otherwise the wallet signs and sends it.
6. When the next hour is posted, the order fills at that index plus the crowding premium. Closing works the same way: it pays out at the next hour's index.
7. If a position's value falls under its maintenance margin, anyone can liquidate it for a fee and the trader gets back what is left.
8. Liquidity providers deposit into the pool at a share price that counts every open position's current profit or loss, so nobody can leave just before a loss or join just after a gain.

## Tech stack

- Program: Rust, Anchor 1.2.2, SPL Token; tested with LiteSVM (32 rule tests against the compiled program).
- Keepers, read API and faucet: Node 20+, `@anchor-lang/core`, `@solana/web3.js`, `@solana/spl-token`; data from the Steam Web API, Steam Community and SteamCharts.
- Console: Vite, React 19, Tailwind CSS v4, shadcn components on Base UI, Recharts, Lucide icons, Zustand; wallets through `@solana/wallet-adapter` with Wallet Standard.
- Hosting: Vercel for the site, Caddy and pm2 on a server for the keepers, API and faucet.
- Testing: 133 tests (32 program, 90 keeper and server, 11 console), run in GitHub Actions on every push; a headless-Chrome script that drives the live console with a real wallet.

## What's live

- Site: https://peak-beta-jade.vercel.app (trading console at https://peak-beta-jade.vercel.app/app/)
- Code: https://github.com/subheeksh5599/peak
- Program on devnet: https://explorer.solana.com/address/4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F?cluster=devnet

On Solana devnet: eight markets, five open since about 22:00 UTC on 7 December 2026 and three listed on 8 December; three keepers voting every hour since 16:30 UTC that day; a faucet that gives each wallet 1,000 test USDC and 0.02 SOL for fees; a public API with market, pool, position and keeper data. A pool deposit, a withdrawal, orders, cancels, two fills and two settlements have gone through on devnet, each with an explorer link in docs/EVIDENCE.md. A wallet that is not ours has had two orders filled. The event pause fired on two markets on 8 December. Anyone can check the keepers with no key: `npm run verify` rebuilds every market's index from the chain and compares each hour with SteamCharts (all eight matched at 05:08 UTC on 8 December).

A liquidation has now fired on devnet: keeper 0 closed a 3x Dota 2 long at 11:03 UTC on 8 December after a larger short flipped the crowd (both wallets were ours, see [EVIDENCE](EVIDENCE.md#liquidation-on-devnet-8-dec-2026)). Not done yet: all three keeper keys are run by me, and the program has not been audited. A publisher knows its own sale dates before the store shows them, which the pause cannot catch, and all three keepers read the same store endpoint for events.

## What's next

- Hand two of the three keeper keys to independent operators, on separate machines and RPC providers.
- Move the program's upgrade authority to a multisig and the admin key off a file, as listed in docs/SECURITY.md.
- Open markets on a full 24-hour warm-up (devnet uses 6 hours so it could trade the same day).
- List more games as they pass the listing rule.
- Mainnet with real USDC once the above are done.

## Team

Solo builder. GitHub: https://github.com/subheeksh5599 · X: https://x.com/KomariS18774
