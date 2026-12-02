# Evidence

This is the one file in the repo that names outside products, on purpose: a claim about the market needs its sources on the record. Each row says whether it was re-read for this repo.

## The problem

| Claim | Source | Re-read |
|---|---|---|
| Solflare disabled new prediction-market buys after Kalshi restricted API access to DFlow, its provider; users were asked to close open positions. Published Jul 3 2026, updated Jul 7 2026. | [Solflare blog](https://solflare.com/blog/solflare-prediction-markets-temporary-pause/) | Yes, Dec 2 2026. No return notice found on that page. |
| Phantom switched prediction-market providers in June 2026. | not linked yet | **No.** Add the source before quoting it. |
| Polymarket builder fees: rates set within platform limits, one change per 7 days, 3-day notice, daily payouts with a $0.10 minimum. | [Polymarket docs: builder fees](https://docs.polymarket.com/programs/builders/fees) | Yes, Dec 2 2026. |
| Polymarket can revoke builder fees "for any reason or no reason". | cited against the page above | **Phrase not found** on the fees page when re-read; it may be in the Builder Program terms. Find it before quoting. |
| Jupiter's Prediction API serves Polymarket and Kalshi markets to apps. | [Jupiter developer docs](https://dev.jup.ag/) | Not re-read. This is the closest neighbour: markets served to apps, but not the app's own. |

## The market program

| Claim | Source | Re-read |
|---|---|---|
| Program ID `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` is the same on devnet and mainnet-beta. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt) | Yes, and confirmed on-chain by `experiments/chain.test.mjs`. |
| Every USDC↔YES/NO swap pays 2% of the USDC leg; 50% to the market creator, 50% to the protocol. YES↔NO swaps are free. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt), [Predict on futard.io](https://www.futard.io/launch/E4qjZxcFtC2dHmyq9GBZU1UeRQLbVVKkdNadjyCoSsyn) | Yes (docs). Not yet observed in a real swap. |
| `resolveMarket` is authority-only and only after expiry. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt) | Yes (docs). Not yet tested. |
| Devnet test USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`; faucet `POST https://pm-amm-devnet.vercel.app/api/faucet` gives 1,000 per wallet per hour; burner wallets for end users. | [pm-AMM llms.txt](https://predict-pm-amm.dev/llms.txt) | Mint confirmed on-chain; faucet not yet called. |
| The program is upgradeable. Upgrade authority: devnet `ETGKSFc7KMu32foPegEGiqFiDX3B2bPXhiFhvm8K7R6Y`, mainnet `2TBg1fasPKnBczbtJpvD6LmEUxNnCoigTDQHB3VnUpv7`. | on-chain, `experiments/chain.test.mjs` | Yes. |

## The price feed

| Claim | Source | Re-read |
|---|---|---|
| Pyth SOL/USD price update account `7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE`, owned by the Pyth receiver `rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ`, feed ID `ef0d8b6f…c280b56d`, live on devnet and mainnet. | on-chain, `experiments/chain.test.mjs` | Yes: 22 s old on devnet at slot 528694436. |
