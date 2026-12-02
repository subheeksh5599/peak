# Evidence

This is the one file in the repo that names outside products, on purpose: a claim about the market needs its sources on the record. Each row says whether it was re-read for this repo (Dec 2 2026).

## The problem

| Claim | Source | Re-read |
|---|---|---|
| Solflare disabled new prediction-market buys after Kalshi restricted API access to DFlow, its provider; users were asked to close open positions. Published Jul 3 2026, updated Jul 7 2026. | [Solflare blog](https://solflare.com/blog/solflare-prediction-markets-temporary-pause/) | Yes. No return notice found on that page. |
| Phantom ran Kalshi markets from December 2025; World replaced them inside Phantom on Jul 1 2026; about a week later World announced a move to Robinhood Chain and gave no technical reason. | [Yahoo Finance / BeInCrypto](https://finance.yahoo.com/markets/crypto/articles/hottest-prediction-market-crypto-just-182250037.html) | Yes. What Phantom uses now was not checked. |
| Polymarket builder fees: rates set within platform limits, one change per 7 days, 3-day notice, daily payouts with a $0.10 minimum. | [Polymarket docs: builder fees](https://docs.polymarket.com/programs/builders/fees) | Yes. |
| Polymarket can revoke builder fees "for any reason or no reason". | cited against the page above | **Phrase not found** on the fees page. It may be in the Builder Program terms; find it before quoting. |

## The neighbours, across chains

| Product (chain) | Practice | Gap it leaves | Source | Re-read |
|---|---|---|---|---|
| Myriad (BNB Chain, Abstract, Linea), owned by Dastan (Decrypt, Rug Radio) | Markets embedded in Decrypt articles and Rug Radio; API, JS SDK and revenue share for integrators; reports 6M+ trades and $100M cumulative volume by late Nov 2025 | Integrators show Myriad's markets; they do not create their own | [web3wagmi guide](https://blog.web3wagmi.com/myriad-guide), [Decrypt](https://decrypt.co/331611/the-future-of-prediction-markets-is-content-native) | Yes (guide) |
| Azuro (EVM chains) | Shared liquidity layer; frontends ("affiliates") earn a share of pool margin on volume they originate; 30+ apps, ~$250M volume by late 2024; AZUR token ~99% below peak | Odds and outcomes come from whitelisted data providers; frontends do not create markets | [Onchain Atlas](https://www.onchainatlas.org/azuro-protocol/history) | Yes |
| Polymarket embeds (Polygon) | Live-odds widget for websites and Substack | Display only; trading happens on Polymarket | [Polymarket help: embeds](https://docs.polymarket.com/polymarket-learn/FAQ/embeds) | Yes |
| PredictWidget, PredScope | Third-party embeddable odds widgets of other venues' markets | Display only | [PredictWidget](https://predictwidget.com/embed-prediction-market-widget), [PredScope](https://predscope.com/guide/embed-widget) | Search snippet only |
| Jupiter Prediction API (Solana) | Serves Polymarket and Kalshi markets to apps | The markets are not the app's own: the rented model | [Jupiter developer docs](https://dev.jup.ag/) | Not re-read |
| Shift Markets, TruePredict | White-label prediction venue software for operators | Whole-platform licence and custody | [Shift Markets](https://finance.yahoo.com/markets/crypto/articles/shift-markets-launches-white-label-142200767.html), [TruePredict](https://www.truepredictsoftware.com/white-label-prediction-platform) | Search snippet only |
| Solana Actions / Blinks | Transactions from links that unfurl in social feeds | Phantom's developer docs say Blink buttons no longer trigger transactions, with no plans to resume | [builderz guide](https://builderz.dev/blog/solana-blinks-actions-guide) | Yes (cites Phantom docs; Phantom page not opened) |

## The market program

| Claim | Source | Re-read |
|---|---|---|
| Program ID `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` is the same on devnet and mainnet-beta. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt) | Yes, and confirmed on-chain by `experiments/chain.test.mjs`. |
| Every USDC↔YES/NO swap pays 2% of the USDC leg; 50% to the market creator, 50% to the protocol. YES↔NO swaps are free. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt), [Predict on futard.io](https://www.futard.io/launch/E4qjZxcFtC2dHmyq9GBZU1UeRQLbVVKkdNadjyCoSsyn) | Yes (docs). Not yet observed in a real swap. |
| A swap can no longer skip the creator's half: passing no creator account now requires the signer to be the market authority. | [bet-vault-v2.md, "Also fixed"](https://github.com/sparkfun-labs/pm-amm/blob/main/doc/bet-vault-v2.md) | Yes (docs). |
| `resolveMarket` is authority-only and only after expiry; there is no built-in oracle. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt), [hackathon kit](https://predict-pm-amm.dev/hackathon.md) | Yes (docs). Not yet tested. |
| Commitment vaults: anyone opens one; commits set the launch price; `launch_vault_market` is permissionless after the window when `total ≥ min_total` and deposits the whole pot as liquidity; committers become LPs. | [api-reference.md](https://github.com/sparkfun-labs/pm-amm/blob/main/doc/api-reference.md), [hackathon kit](https://predict-pm-amm.dev/hackathon.md) | Yes (docs). Who becomes the launched market's authority was **not found** in the docs. |
| On a bet-vault-launched market, `market.authority` is the vault PDA, and the creator half of the fee is the vault's LP compensation. | [bet-vault-v2.md](https://github.com/sparkfun-labs/pm-amm/blob/main/doc/bet-vault-v2.md) | Yes (docs). |
| The pm-AMM curve keeps LP loss-versus-rebalancing uniform over price and time; constant-product LPs face growing losses as expiry nears. | [Paradigm paper](https://www.paradigm.xyz/writing/pm-amm), [MetaDAO: Predict](https://metadao.fi/companies/predict) | Yes (summary). |
| Devnet test USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`; faucet gives 1,000 per wallet per hour; burner wallets get 1,000 mUSDC + 0.02 SOL. | [hackathon kit](https://predict-pm-amm.dev/hackathon.md) | Mint confirmed on-chain; faucet not yet called. |
| The program is upgradeable. Upgrade authority: devnet `ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y`, mainnet `2TBg1fasPKnBczbtJpvD6LmEUxNnCoigTDQHB3VnUpv7`. | on-chain, `experiments/chain.test.mjs` | Yes. |

## The price feed

| Claim | Source | Re-read |
|---|---|---|
| Pyth SOL/USD price update account `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`, owned by the Pyth receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, feed ID `ef0d8b6f…c280b56d`, live on devnet and mainnet. | on-chain, `experiments/chain.test.mjs` | Yes: 15 s old on devnet at slot 528697201. |
