# yesno: the full pitch

> Design stage. Nothing below is built except the chain checks in `experiments/`. Figures with a source are in [EVIDENCE.md](EVIDENCE.md).

## The user and the problem

**Who:** a wallet, a community site or a trading app that wants a prediction tab its users trade in.

**Today:** that tab is rented. The app integrates a provider, the provider holds access to an upstream market platform, and the app earns a fee share under that platform's program terms. Each link can be cut without the app's say:

- A large Solana wallet disabled new prediction buys the day its provider lost API access to the upstream platform, and asked users to close open positions. Its post said the disruption "came from an upstream decision outside our control".
- Another large wallet changed prediction providers mid-year.
- A major platform's builder-fee program is governed by its own terms, with rate changes gated by the platform.

The app has no market of its own to fall back on.

## The mechanism

1. The host creates a market from its own wallet on a public on-chain market program. Its wallet is recorded as the market's creator.
2. The host pastes one `<script>` tag. The tag reads the market, shows the price, and lets a visitor buy YES or NO in one tap.
3. On every USDC↔YES/NO swap the program charges 2% of the USDC leg and credits half to the creator's USDC account, inside the visitor's own transaction. The host's 1% is paid by the program, per trade.
4. Price markets ("SOL above $X at time T?") are settled by a resolver that reads the Pyth SOL/USD account after the end time and calls resolve with the host key. Custom questions are resolved by the host.
5. Winners claim from the same tag.

## Why it belongs on Solana

- **The market program already exists and is live on mainnet** under the same program ID as devnet. yesno writes no on-chain code; it is the distribution layer the program is missing.
- **Fees are a chain transfer.** The creator fee moves inside the swap. No payout schedule, no minimum, no account with a platform.
- **The price is on-chain.** The Pyth SOL/USD price update account is a Solana account any program or script reads; the checks read it on both clusters.
- **One-tap trades are cheap enough to embed.** A visitor's swap is one transaction at Solana fees, which is what lets a widget on someone else's page make sense.

## Demo beats (2.5 min)

1. **Hook.** A wallet's prediction tab went dark because a provider was cut off upstream.
2. **Create.** Make "SOL above $X at 7 PM IST?" in the console; show the transaction.
3. **Embed.** Paste one tag into a site. A visitor gets a burner wallet and buys YES.
4. **Second site.** The same tag on a wallet-style page, same market.
5. **Fees.** The host's 1% arriving on-chain, in the creator account, per trade.
6. **Settle.** The market resolves from Pyth; an early resolve attempt is refused; the visitor claims.
7. **Close.** "Your markets, your fee, no provider in between. Same program on mainnet."

## Who pays

Visitors pay the 2% swap fee on the USDC leg. Half goes to the host, half to the program's protocol account. yesno itself takes nothing; it is a kit.

## Risks, stated plainly

| Risk | Answer |
|---|---|
| "Just use an aggregator API" | Then the markets are still someone else's. yesno is for hosts who want their own markets and their own fee. It is not the only option. |
| Hosts must fund liquidity | True. The console makes the pool size explicit; small markets need small pools. |
| Custom questions are host-settled | True, and labelled so in the tag. Only price markets are automated. |
| The resolver holds a key | True. It is automation of the host's own decision, not a trustless oracle. |
| The market program is upgradeable | True. Its upgrade authority is the one upstream lever left; the checks print it. |
| No real third-party sites yet | The demo sites are ours. Real embeds need outreach. |

## Day-one kill checks

| Check | Result |
|---|---|
| Program live on devnet and mainnet | Passed, `experiments/chain.test.mjs` |
| Pyth SOL/USD readable and fresh on devnet | Passed, `experiments/chain.test.mjs` |
| Devnet test USDC mint usable | Passed, `experiments/chain.test.mjs` |
| A real swap credits the creator account 1% | **Not run yet.** If it fails, the fee story dies and the pitch changes. |
| Early resolve is refused | **Not run yet.** |
