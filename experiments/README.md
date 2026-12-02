# Day-one checks

`node --test experiments/` (or `npm test`). Read-only JSON-RPC, no keys, no dependencies.

| Check | What it proves |
|---|---|
| `the market program is deployed and executable on devnet` | The program the kit builds on is live where the demo runs; prints its upgrade authority. |
| `the market program is deployed and executable on mainnet` | The same program ID runs on mainnet; prints its upgrade authority. |
| `the SOL/USD price account on devnet is fresh and is the SOL/USD feed` | The resolver's input exists on devnet, is owned by the Pyth receiver, carries the SOL/USD feed ID and was published in the last 5 minutes. |
| `the SOL/USD price account on mainnet is fresh and is the SOL/USD feed` | Same on mainnet. |
| `the devnet test USDC mint exists with 6 decimals` | The collateral mint the faucet pays out is real. |

Results from Dec 2 2026 are pasted in the main [README](../README.md#-run-the-day-one-checks).
