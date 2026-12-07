# Deploy

## Public site: Vercel

`web/` is deployed as a static Vercel project (`peak`, framework none, no build step):
landing at `/`, console at `/app/`. Live: https://peak-beta-jade.vercel.app

- `web/vercel.json` holds the config: `/app` 301s to `/app/`, `/app/assets/*` and
  `/_next/static/*` are cached immutable (hashed names), `/` and `/app/` are `no-cache`.
- `/api/*` is an external rewrite to the VPS (`https://peak.187.127.137.136.sslip.io/api/*`):
  the read API and the faucet (GET and POST) answer through the Vercel origin, so the browser
  never talks to the VPS hostname.
- The config lives inside `web/` because the Vercel project root is `web/`.
  `app/scripts/publish.mjs` only replaces `web/app/`, so rebuilding the console keeps it.

Redeploy after changing the console or landing:

```bash
(cd app && npm run build)        # publishes app/dist into web/app
cd web && npx vercel deploy --prod --yes
```

`web/.vercel/` (the project link) is gitignored. The GitHub integration is disconnected on purpose:
pushes do not deploy, the command above does.

## Backend: VPS behind Caddy

`deploy/keeper-vps.sh` runs the keepers, read API (127.0.0.1:8799) and faucet (127.0.0.1:8792).
`deploy/site-vps.sh` installs the `peak-site` block from `deploy/Caddyfile.peak` into
`/etc/caddy/Caddyfile` (backup, validate, reload; other sites untouched).

Faucet per-IP limit: requests arrive from Vercel's egress IPs, so Caddy forwards
`X-Vercel-Forwarded-For` (the real client, set by Vercel, client values overwritten) as
`X-Forwarded-For` when present, and `{remote_host}` otherwise. Someone calling the VPS hostname
directly can forge that header and get around the per-IP limit. The per-wallet daily limit and the
daily SOL cap still apply, and the faucet only hands out devnet test tokens.
