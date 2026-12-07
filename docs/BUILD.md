# Build plan

| Step | Ships | Accepted when |
|---|---|---|
| 1 | Program: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, marked-to-market pool, positions, funding, liquidation | ✅ 27 rule tests pass against the compiled program in LiteSVM |
| 1b | Drift check on real data | ✅ `experiments/drift.mjs`: worst chart-reader edge 458 → 73 bps on a month of 15 games |
| 2 | Index library and Steam readers | ✅ 16 tests pass, 5 of them on live Steam data |
| 3 | Devnet deploy + test USDC mint + faucet | ✅ program `4yVXJzrZ…ywv4F` on devnet, mint and setup transactions in `deploy/devnet.json`; `trade.mjs faucet` mints test USDC (admin key) |
| 4 | Keeper loop | ✅ live on an always-on server since 7 Dec 16:30 UTC. Three keeper keys each vote one sample per listed game per hour, then cranks every pending fill and settlement for that hour; every post's transaction and the matching SteamCharts point are written to a public log |
| 5 | Seed the first markets | five games listed by the rule from the live chart (Counter-Strike 2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2); each reaches a ready index after 6 accepted hours |
| 6 | Trading app | a stranger with a wallet can get test USDC, open, watch and close a position, and provide liquidity, from the page |
| 7 | Liquidation bot | built into the keeper (simulates, then sends); accepted when it closes an unhealthy devnet position, with its transaction linked |
| 8 | Independent keepers | at least two of the three keeper keys are run by people other than me |
