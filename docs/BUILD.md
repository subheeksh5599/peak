# Build plan

| Step | Ships | Accepted when |
|---|---|---|
| 1 | Program: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, marked-to-market pool, positions, funding, liquidation | ✅ 27 rule tests pass against the compiled program in LiteSVM |
| 1b | Drift check on real data | ✅ `experiments/drift.mjs`: worst chart-reader edge 458 → 73 bps on a month of 15 games |
| 2 | Index library and Steam readers | ✅ 12 tests pass, 5 of them on live Steam data |
| 3 | Devnet deploy + test USDC mint + faucet | the program ID answers on devnet and a fresh wallet can get test USDC |
| 4 | Keeper loop | three keeper keys each vote one sample per listed game per hour, then cranks every pending fill and settlement for that hour; every post's transaction and the matching SteamCharts point are written to a public log |
| 5 | Seed the first markets | Counter-Strike 2, Dota 2, Slay the Spire 2 and Phantom Blade Zero each reach a ready index on devnet |
| 6 | Trading app | a stranger with a wallet can get test USDC, open, watch and close a position, and provide liquidity, from the page |
| 7 | Liquidation bot | closes an unhealthy devnet position without anyone's help, with its transaction linked |
| 8 | Independent keepers | at least two of the three keeper keys are run by people other than me |
