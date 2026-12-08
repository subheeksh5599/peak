# Build plan

Each step, what it ships, and the line it was accepted on. ✅ means the line was met and checked; the others say what is still missing.

| Step | Ships | Accepted when | Status |
|---|---|---|---|
| 1 | Program: keeper quorum, index, breaker, next-hour fills, drift funding, skew premium, open-interest cap, marked-to-market pool, positions, funding, liquidation | 27 rule tests pass against the compiled program in LiteSVM | ✅ 27 pass locally and in CI |
| 1b | Drift check on real data | the best chart-reading strategy no longer clears the fees | ✅ `experiments/drift.mjs`: worst chart-reader edge 458 → 73 bps on a month of 15 games |
| 2 | Index library and Steam readers | index, breaker and listing tests pass, and the readers work against Steam's live services | ✅ `keeper/test/index.test.mjs` 7, `keeper/test/live.test.mjs` 10 |
| 3 | Devnet deploy + test USDC mint | program on devnet, mint and setup transactions recorded | ✅ program `4yVXJzrZ…ywv4F`, every address and transaction in `deploy/devnet.json` |
| 4 | Keeper loop | three keeper keys vote every hour from three sources, crank every pending fill and settlement, and log every transaction | ✅ live since 7 Dec 2026 16:30 UTC; keeper 2 moved from SteamCharts to the Steam Community hub, SteamCharts now audits every closed hour; vote order rotates hourly and the third keeper stands down once the hour closes |
| 5 | Seed the first markets | five games listed by the rule from the live chart, each with a ready index after 6 accepted hours | ✅ Counter-Strike 2, Dota 2, Rust, Wallpaper Engine, Slay the Spire 2, all open since about 22:00 UTC on 7 Dec |
| 6 | Read API and faucet | the console can read every market, the pool, a wallet's positions and the keeper log; a stranger can get test USDC without the admin key | ✅ `keeper/src/api.mjs`, `keeper/src/faucet.mjs` live behind `/api`; the faucet holds only the test mint's authority; 20 API and 12 faucet tests |
| 7 | Trading app | a stranger with a wallet can get test USDC, open, watch and close a position, and provide liquidity, from the page | ✅ live at https://peak-beta-jade.vercel.app/app/; deposit, withdraw, three orders and a cancel sent from it on devnet ([EVIDENCE.md](EVIDENCE.md#trades-through-the-console-on-devnet-7-8-dec-2026)); two positions opened, filled at 03:03 UTC, closed and settled at 04:04 UTC, paying 93.21 and 46.93 back |
| 8 | Hosting | the site and API on one public origin, services not reachable directly | ✅ Vercel serves `web/` and rewrites `/api/*` to Caddy; API and faucet bind to 127.0.0.1 |
| 9 | CI | every suite runs on every push | ✅ three jobs (keeper, program, console) in `.github/workflows/tests.yml`, green |
| 10 | Liquidation bot | closes an unhealthy devnet position, with its transaction linked | Built into the keeper (simulates every filled position, sends what the program accepts). **Not yet seen firing**: no devnet position has fallen under maintenance |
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

Tests: `npm test` (74), `cd app && npm test` (11), `cargo test -p peak --test rules` (27, after `anchor build`).

Deploy: `deploy/keeper-vps.sh` (keeper, API, faucet under pm2, daily log rotation), `deploy/site-vps.sh` (Caddy site block), then `(cd app && npm run build) && cd web && npx vercel deploy --prod --yes`. Details in [deploy/README.md](../deploy/README.md).
