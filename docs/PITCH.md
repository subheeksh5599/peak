# yesno: the final pitch

> Design stage. Nothing below is built except the chain checks in `experiments/`. Every figure with a source is in [EVIDENCE.md](EVIDENCE.md), which is also where the products described here by their practice are named.

**One line:** the prediction tab you own. One script tag puts your own markets on your page, your visitors trade without leaving it, and the program pays you 1% of every trade.

## 1. The user and the problem

**Who:** a wallet, a community site, a newsletter or a trading app that wants a prediction tab its users trade in.

**Today the tab is rented.** The app shows a provider's markets, the provider depends on an upstream venue, and the app's revenue is a share set by someone else's program terms. This year showed what that costs:

- A large Solana wallet paused new prediction buys the day its provider lost API access upstream, and told users to close open positions. Its post called it "an upstream decision outside our control".
- Another large Solana wallet replaced its market source on Jul 1. About a week later the new source announced it was moving to another chain, giving no technical reason.

In both cases the app owned nothing it could fall back on.

## 2. What already exists, across chains

I looked at every model that puts prediction markets in front of someone else's audience. Each one has part of the answer.

| Model (chain) | What it proves | What it leaves out |
|---|---|---|
| Newsroom-owned venue with markets embedded in its own articles (BNB Chain, Abstract, Linea) | Markets inside content work: the venue reports more than six million trades | The markets belong to the venue. Other builders integrate its markets for a revenue share; they do not create their own |
| Betting liquidity layer whose frontends earn a share of the margin they bring in (EVM chains) | Paying the frontend per trade recruits distribution: 30+ apps | Frontends cannot create markets: odds and outcomes come from whitelisted data providers |
| Odds embeds from the largest venue, plus third-party widget sites | Publishers want live markets on their pages | Display only. The reader leaves the page to trade, and the venue keeps the trade |
| Prediction API that serves big venues' markets to Solana apps | Apps want one integration | It is the rented model, and the dependency this pitch is about |
| White-label venue software | Operators want their own markets and their own brand | You license a whole platform, run custody and wait months |
| Transaction links that unfurl in social feeds (Solana) | One-tap trades where people already are | The largest Solana wallet no longer executes them and has no plans to resume. I dropped this channel |

**The gap:** nobody lets an ordinary site **create** its own markets, **trade them in place**, **get paid per trade by the program**, and **skip the capital** if its readers will seed them.

## 3. What changed after the research

| Before | After | Why |
|---|---|---|
| Host must fund every pool | Two modes: host-seeded, or **crowd-seeded** through the program's commitment vaults (readers commit, the market launches only if the target is met, committers become LPs) | Upfront liquidity is the cost every operator model carries. The engine already has a primitive that removes it |
| "Nobody can switch it off" as a slogan | **No server in the trade path.** The tag is one static, self-hostable file that talks only to an RPC. If yesno vanished, every market would keep trading and paying out | This turns the slogan into a check: run a copied tag with our hosts unreachable |
| "Settles automatically from Pyth" | **Settlement receipt.** The resolver records the Pyth account, publish time, price and strike; the tag shows it and a public script re-checks it. Custom questions say "settled by <host address>" | The program's resolve is creator-only, so the resolver signs with the host key. Showing the reading is the honest version |
| Fee dashboard | **Traction board** with per-site attribution: each trade carries a memo naming the embedding site; the board shows unique traders, trades, volume and fees per site | Per-trade payouts are what recruit distribution, and a host needs to see what each placement earns |
| Social-feed transaction links as a second channel | Dropped | The biggest Solana wallet stopped executing them |
| Aggregated markets as a fallback | Not added | That brings back the dependency |

## 4. The mechanism

1. **Create.** From the console, the host picks a template (Pyth price market or custom question) and a liquidity mode. Host-seeded: one transaction creates the market and pool, with the host's wallet as creator. Crowd-seeded: one transaction opens a commitment vault with a commit window and a minimum total.
2. **Embed.** The console prints `<script src=".../yesno.js" data-market="…">`. Paste it anywhere.
3. **Seed (crowd mode).** Readers commit YES or NO in the tag. If the target is met when the window closes, anyone can launch the market at the crowd's odds; the pot becomes the pool.
4. **Trade.** One tap. The tag builds the swap with a site memo. The program takes 2% of the USDC leg and credits half to the market creator inside the same transaction.
5. **Settle.** After the end time, the resolver reads Pyth SOL/USD, resolves with the host key and records the receipt. Custom questions are resolved by the host in the console.
6. **Claim.** Winners claim in the tag.

## 5. Why Solana, and why this market engine

- **The engine is live on mainnet** under the same program ID as devnet, so the demo runs on the same code a real host would use. yesno writes no on-chain code. It is the distribution layer this engine is missing.
- **The fee is a chain transfer.** The creator half moves inside each swap: no payout schedule, no minimum, no account to apply for. The engine's published change log says a swap can no longer skip the creator's half.
- **The AMM fits small, short markets.** The pm-AMM curve spreads liquidity providers' losses evenly over time and price, where a constant-product pool's LPs lose most as expiry approaches. That is what makes it reasonable to ask readers to be the LPs in crowd mode. An order book would need market makers a small site does not have.
- **Crowd seeding exists on-chain.** Commitment vaults set the opening price from what readers commit and only launch when the target is met. yesno puts them in a tag.
- **The price is an account.** The Pyth SOL/USD price update account is a Solana account the resolver and any verifier read directly.
- **Embedding needs cheap one-tap trades.** A visitor's swap is one transaction at Solana fees.

## 6. Demo (2.5 min)

1. **Hook.** Two wallet prediction tabs went dark or changed hands this year because of decisions upstream.
2. **Create.** "SOL above $X at 7 PM IST?" in the console. Show the transaction and the host as creator.
3. **Embed.** Paste one tag into a community page. A visitor gets a burner wallet and buys YES.
4. **Second site.** The same tag on a wallet-style page. The traction board splits the trades by site.
5. **Fees.** The host's 1% in its USDC account, per trade, on the explorer.
6. **Crowd mode.** A second market with zero host capital: two readers commit, and it launches at their odds.
7. **Settle.** An early resolve is refused. After the end time it resolves from Pyth; the tag shows the receipt; the visitor claims.
8. **Close.** Block our domain and reload the copied tag: it still trades. "Your markets, your fee, nothing of ours in the path. Same program on mainnet."

## 7. Who pays

Visitors pay the 2% swap fee on the USDC leg. Half goes to the market creator, half to the protocol. yesno takes nothing. It is a kit.

## 8. Risks, stated plainly

| Risk | Answer |
|---|---|
| "Just use an aggregator API" | Then the markets are still someone else's. yesno is for hosts who want their own markets and their own fee. It is not the only option |
| Who earns the fee in crowd mode | **Unknown until build step 2.** On the engine's other vault type the launched market's authority is the vault. If that holds here, crowd-mode fees go to the reader-LPs, not the host, and the pitch says so: crowd mode is the zero-capital tier, host mode is the earning tier |
| Custom questions are host-settled | True, and the tag says so. Only price markets are automated |
| The resolver holds a key | True. It automates the host's own decision; the receipt makes it checkable, not trustless |
| The engine is upgradeable | True. Its upgrade authority is the one upstream lever left, and the checks print it on every run |
| Traction is self-made | The demo sites are ours. Real embeds need outreach from the owner's accounts |

## 9. Day-one kill checks

| Check | Result |
|---|---|
| Engine live on devnet and mainnet | Passed, `experiments/chain.test.mjs` |
| Pyth SOL/USD readable and fresh on devnet | Passed, `experiments/chain.test.mjs` |
| Devnet test USDC mint usable | Passed, `experiments/chain.test.mjs` |
| A real swap credits the creator 1% | **Not run.** If it fails, the fee story dies |
| Authority and fee recipient of a vault-launched market | **Not run.** Decides how crowd mode is pitched |
| Early resolve is refused | **Not run** |
| The tag runs from a copied file with our hosts unreachable | **Not run** |
