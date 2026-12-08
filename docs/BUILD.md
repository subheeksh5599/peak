# Build plan

Each step, what it ships, and the line it was accepted on. ✅ means the line was met and checked; the others say what is still missing.

| Step | Ships | Accepted when | Status |
|---|---|---|---|
| 1 | Program: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, marked-to-market pool, positions, funding, liquidation | the rule tests pass against the compiled program in LiteSVM | ✅ 32 pass locally and in CI (27 first, 5 added with the event pause) |
| 1b | Drift check on real data | the best chart-reading strategy no longer clears the fees | ✅ `experiments/drift.mjs`: worst chart-reader edge 458 → 73 bps on a month of 15 games |
| 2 | Index library and Steam readers | index, breaker and listing tests pass, and the readers work against Steam's live services | ✅ `keeper/test/index.test.mjs` 7, `keeper/test/live.test.mjs` 10 |
| 3 | Devnet deploy + test USDC mint | program on devnet, mint and setup transactions recorded | ✅ program `4yVXJzrZ…ywv4F`, every address and transaction in `deploy/devnet.json` |
| 4 | Keeper loop | three keeper keys vote every hour from three sources, crank every pending fill and settlement, and log every transaction | ✅ live since 7 Dec 2026 16:30 UTC; keeper 2 moved from SteamCharts to the Steam Community hub, SteamCharts now audits every closed hour; vote order rotates hourly and the third keeper stands down once the hour closes |
| 5 | Seed the first markets | five games listed by the rule from the live chart, each with a ready index after 6 accepted hours | ✅ Counter-Strike 2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2, all open since about 22:00 UTC on 7 Dec. Call of Duty, Cyberpunk 2077 and GTA V Enhanced listed at 05:00 UTC on 8 Dec (8 markets; the three new ones warming up) |
| 6 | Read API and faucet | the console can read every market, the pool, a wallet's positions and the keeper log; a stranger can get test USDC without the admin key | ✅ `keeper/src/api.mjs`, `keeper/src/faucet.mjs` live behind `/api`; the faucet holds only the test mint's authority; 21 API and 12 faucet tests |
| 7 | Trading app | a stranger with a wallet can get test USDC, open, watch and close a position, and provide liquidity, from the page | ✅ live at https://peak-beta-jade.vercel.app/app/; deposit, withdraw, three orders and a cancel sent from it on devnet ([EVIDENCE.md](EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026)); two positions opened, filled at 03:03 UTC, closed and settled at 04:04 UTC, paying 93.21 and 46.93 back |
| 8 | Hosting | the site and API on one public origin, services not reachable directly | ✅ Vercel serves `web/` and rewrites `/api/*` to Caddy; API and faucet bind to 127.0.0.1 |
| 9 | CI | every suite runs on every push | ✅ three jobs (keeper, program, console) in `.github/workflows/tests.yml`, green |
| 10 | Liquidation bot | closes an unhealthy devnet position, with its transaction linked | ✅ keeper 0 liquidated a 3x Dota 2 long at 11:03 UTC on 8 Dec ([`FH5zLpQL…vRLCvMyn`](https://explorer.solana.com/tx/FH5zLpQLbvRc1ypSKXXnjmq15Lh4zPScJrihXoFxaPjY8takiyraHfntPicSVDKUc6ACAK3Vsm5qStkvRLCvMyn?cluster=devnet)); both wallets ours, see [EVIDENCE.md](EVIDENCE.md#liquidation-on-devnet-8-dec-2026) |
| 10b | Event pause | new positions and fills on a market stop while 2 of 3 keepers vote a Steam event (free weekend, discount of 50% or more on devnet, paid game going free); exits never stop; one keeper cannot pause; no vote more than 14 days ahead | ✅ 5 rule tests and 9 keeper tests; program upgraded on devnet 8 Dec 04:58 UTC; Cyberpunk 2077 (70% off) and GTA V Enhanced (50% off) paused by all three keepers at 05:05 UTC; an open and cancel on Rust went through the guard afterwards ([EVIDENCE.md](EVIDENCE.md#event-pause-on-devnet-8-dec-2026)) |
| 10c | Keyless verify | anyone can rebuild every index from the chain and audit it against SteamCharts with no key | ✅ `npm run verify`; at 05:08 UTC on 8 Dec all 8 indexes matched their rebuild ([EVIDENCE.md](EVIDENCE.md#check-the-keepers-yourself-npm-run-verify)); 6 tests in `keeper/test/verify.test.mjs` |
| 11 | Independent keepers | at least two of the three keeper keys are run by people other than me | **Pending**: all three keys run on one server, run by me |

## Run locally

The console in dev mode against the live backend:

```bash
cd app && npm install
PEAK_API_ORIGIN=https://peak-beta-jade.vercel.app PEAK_FAUCET_ORIGIN=https://peak-beta-jade.vercel.app npm run dev
# open http://localhost:5173/app/
```

`npm run dev` copies the program's IDL into the console first (`app/scripts/sync-idl.mjs`). Vite proxies `/api/faucet` to `PEAK_FAUCET_ORIGIN` and every other `/api` path to `PEAK_API_ORIGIN`.

Your own backend, from the repo root with `.env` filled from `.env.example`:

```bash
npm install
npm run keeper                                   # votes, cranks fills and settlements, liquidates
node --env-file=.env keeper/src/api.mjs          # read API on PEAK_API_PORT
node --env-file=.env keeper/src/faucet.mjs       # faucet on PEAK_FAUCET_PORT (needs PEAK_FAUCET_KEY)
(cd app && npm run build)                        # typecheck, build, publish into web/app
PEAK_WEB_PORT=8080 PEAK_API_ORIGIN=http://127.0.0.1:<api port> PEAK_FAUCET_ORIGIN=http://127.0.0.1:<faucet port> node scripts/serve.mjs
```

Tests: `npm test` (90), `cd app && npm test` (11), `cargo test -p peak --test rules` (32, after `anchor build`). Keyless check of the live keepers: `SOLANA_RPC_URL=https://api.devnet.solana.com npm run verify`.

Deploy: `deploy/keeper-vps.sh` (keeper, API, faucet under pm2, daily log rotation), `deploy/site-vps.sh` (Caddy site block), then `(cd app && npm run build) && cd web && npx vercel deploy --prod --yes`. Details in [deploy/README.md](../deploy/README.md).
