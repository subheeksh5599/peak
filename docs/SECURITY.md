# PEAK security review

Status: an internal review of the devnet deployment, written by the people who built it. No outside firm has audited the program, the keeper or the services. Treat everything below as a list of known properties and risks, not as assurance.

Scope: the Anchor program `programs/peak/src/lib.rs` (devnet id `4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F`), the keeper (`keeper/src/run.mjs`, `sources.mjs`, `steam.mjs`), the read API (`keeper/src/api.mjs`), the test-USDC faucet (`keeper/src/faucet.mjs`) and the VPS deploy (`deploy/keeper-vps.sh`, `deploy/Caddyfile.peak`). Checked on 2026-12-07.

## Who holds which key

| Key | Public key | Where it lives | What it can do |
|---|---|---|---|
| Admin | `5PmWmN638XPoQxFPAELSYGhdBRZ5y7JauJugRBPkCkmu` | the developer's laptop, `~/.config/solana/id.json` (the default Solana CLI wallet, an unencrypted file). Not on the VPS. | Upgrade the program (it is the upgrade authority). List markets. |
| Keepers 0, 1, 2 | `24B7…CGwh`, `7Wt6…NYvK`, `5ejn…4J4V` | VPS, `/etc/peak/keys/keeper{0,1,2}.json` (root, 0600), and the laptop | Vote hourly player counts. Crank fills, settlements and liquidations (anyone can crank; see below). |
| Faucet | `48QT…wkyw` | VPS, `/etc/peak/keys/faucet.json` (root, 0600), and the laptop | Mint authority of the devnet collateral mint `6BbC…RHsR`: can mint any amount of test USDC. Pays SOL to new wallets. |

`solana program show 4yVXJzrZXAGSrY5ix15JLMP1H6vC5BYuCJv6f95ywv4F -u devnet` on 2026-12-07:

```
Owner: BPFLoaderUpgradeab1e11111111111111111111111
ProgramData Address: FkwMXKCgqUHispu5iSJ7jmNBwEtvS1LKxEEi5E4ehH8i
Authority: 5PmWmN638XPoQxFPAELSYGhdBRZ5y7JauJugRBPkCkmu
Last Deployed In Slot: 530522579
```

The program is upgradeable and the admin key is its upgrade authority.

## The program

### Admin powers

- `init_config` sets the admin, the collateral mint, the vault, the LP mint and every risk parameter, once (the config PDA can only be created once). It has no signer check beyond "whoever pays": the first caller after deploy becomes admin. On devnet the config exists, so this is closed. On a fresh deploy anyone watching the chain could call it between the deploy and the intended `init_config` and pick their own mint, keepers and admin.
- `list_market(app_id)`: admin only (`address = config.admin`). Creates a market; it cannot close, pause or edit one.
- There is no instruction to change parameters, swap keepers, pause trading, or move funds from the vault. The admin cannot take funds through the program as it is.
- But the admin is the upgrade authority. An upgrade can replace the program with code that does anything with the vault (which the config PDA controls), so in practice **the admin key controls every deposited token**. This is the single largest trust assumption in PEAK today.
- Each listed market must be passed to LP deposit and withdraw (`remaining_accounts`, so no open position is left out of the pool value). Listing many markets would eventually exceed what fits in one transaction and stop LP deposits and withdrawals. Only the admin can list, so this is a self-inflicted risk, not an outside one; there is no cap in the program.

### Keeper powers

- `post_sample(hour, players)` accepts a vote only from a configured keeper key, for an hour newer than the last accepted one, not in the future and less than two hours old by the chain clock, once per keeper per hour.
- An hour closes once 2 of 3 votes sit within 10% of their (lower) median; that median is the sample. A jump of more than 30% from the last accepted sample is held, and accepted only if the next hour confirms it.
- The index is the mean of up to 24 accepted hourly samples (trading opens after `min_samples`: 6 on devnet, 24 suggested for mainnet in `deploy/params.mainnet.example.json`).

What a stolen keeper key can do:

- **One key**: no control over which hour closes or when, but some bias. Its vote alone never closes an hour, and a wild value is outvoted. But the median of two votes is the lower one: if the stolen key votes 10% below the truth at the start of the hour (before the keepers, which vote in the first minute of a pass), the next honest vote closes the hour at the stolen key's value. So one key can pull every sample down by up to 10% (not up). With a full 24-hour window that moves the index by at most about 10%/24 per manipulated hour, and by 10% over a day of it. The `audit` lines against SteamCharts would show a steady gap of that size.
- **Two keys**: full control of the samples, within the 30% hold rule (a bigger move needs two consecutive hours). Over a day they can walk the index anywhere, and a holder of two keys could trade against that. **All three keeper keys live on the same VPS**, so a root compromise of that box is two (three) keys. The quorum protects against a bad data source, not against the box.
- **Event pauses.** One stolen key cannot pause a market: the pause is the quorum-th largest vote (`paused_until`), so it needs two keys. Two keys can stop new positions and fills on a market for at most 14 days per vote (`BadPause` past that) and can re-vote; they cannot block closes, settlements, liquidations or cancels, which never read the guard. Every vote is an `EventVoted` event on chain.

Cranks (`fill_position`, `settle_position`, `liquidate`) need a signer but not a particular one: anyone may crank. The program decides whether a fill, settle or liquidation is allowed; the cranker only chooses when. A liquidator is paid `liquidation_fee_bps` of the position's notional, capped at what equity is left.

### What any user can and cannot do

Can: deposit and withdraw liquidity (withdrawal limited to the unreserved part of the vault), open, close and cancel their own positions, crank anyone's ready orders, liquidate unhealthy positions.

Cannot: post samples, list markets, act on another user's position (positions are checked with `has_one = owner`), withdraw liquidity reserved for open positions, trade a market whose index is missing, held or older than `max_staleness_secs` (7200 s).

## The keeper's data

Each keeper reads a different public record of Steam's concurrent-player counter: Steam's per-app Web API count, Steam's top-100 chart, and the Steam Community hub's "In-Game" count. All three are Steam's own counter behind different services and caches. They are not independent measurements; nothing outside Steam measures this number. A Steam outage or a Steam-side error reaches all three. The cross-check catches a single broken endpoint, a parsing bug or a stuck cache, not Steam being wrong. SteamCharts (a third party that polls Steam) is compared with every accepted hour after it closes (`audit` lines in the keeper log). It is a record, not a gate.

## Faucet (devnet only)

`POST /api/faucet {"wallet"}` mints 1,000 test USDC and, if the wallet holds less than 0.02 SOL, sends 0.02 SOL.

Limits: once per wallet per 24 hours; 3 claims per address per UTC day; 0.5 SOL per day in total. State is kept in `/var/log/peak/faucet-state.json`, so restarts do not reset it.

How it can be abused, and what bounds it:

- **The per-wallet limit stops nobody**: wallets are free. The per-address limit is the real one.
- **Per-address limit vs many addresses**: someone with many IPs (proxies, a cloud account) can claim three times per address. SOL out is still capped at 0.5 per day. Test USDC has no cap across addresses. That is accepted on devnet: the test USDC has no value. It does mean devnet pool and position sizes say nothing economic.
- **Hidden SOL cost**: creating the token account for a new wallet costs the faucet about 0.002 SOL in rent, which the daily SOL cap does not count. At 3 claims per address that is small per address, but it is not bounded across addresses. Watch the faucet balance (`GET /api/faucet` reports it).
- **IPv6**: one connection usually controls a whole /64. Addresses are now counted per /64 for IPv6 (fixed, see below).
- **X-Forwarded-For**: the faucet listens on 127.0.0.1 only and trusts the header only with `PEAK_TRUST_PROXY=1`. Caddy overwrites the header with the connecting address (`header_up X-Forwarded-For {remote_host}`), so a client cannot choose its address. The faucet now also reads the last entry, the one the proxy appended, so a proxy that appends rather than overwrites is still safe.
- **CORS `*`**: any website can make its visitors' browsers claim for a wallet the site chooses. Each such claim uses up the visitor's own address quota, so it does not raise the totals above. Low risk on devnet.
- **Mint authority**: whoever holds the faucet key can mint unlimited collateral. On devnet that key is on the VPS.

## Read API

`GET` only (`405` for anything else), CORS `*`, no secrets, nothing signs (it builds a throwaway keypair it never uses). Everything it returns is already public on chain or in the keeper log. Its risks are about availability:

- Chain reads are cached for `PEAK_API_CACHE_SECS` (20 s). `/api/positions` used to run a full `getProgramAccounts` on every request. The API and the keeper share the same public devnet RPC from the same IP, so hammering that route could get the box rate-limited and delay votes. It is now cached like the others (fixed, see below).
- `/api/history` and `/api/audit` read the whole keeper log (now up to 15 daily files, a few MB at most) on each request. There is no cache and no per-client rate limit. Put a rate limit in Caddy before real traffic.

## The box

- The keeper, API and faucet run as root under pm2 on a shared VPS that hosts other projects. A remote-code bug in the API or faucet process (Node's HTTP stack, a dependency) would give root, and with it all three keeper keys and the faucet key, and access to the other projects on the box. Run PEAK as its own unprivileged user before mainnet.
- API and faucet bind to 127.0.0.1 (checked with `ss -ltnp`); only Caddy is public.
- Keys and env file are root-only (`/etc/peak` 0700, files 0600).
- The keeper log (`/var/log/peak/keeper.jsonl`) is world-readable. It holds only public data (votes, tx signatures, wallet addresses).

## Fixed in this review

| Where | Problem | Fix | Test |
|---|---|---|---|
| faucet | If the SOL transfer failed after the USDC mint, the claim was never recorded and the wallet could mint again | Record the claim as soon as the USDC is minted; a failed SOL send is reported, not retried | `keeper/test/faucet.test.mjs` "a failed SOL send still counts the claim" |
| faucet | An RPC error on `GET /api/faucet` was an unhandled promise rejection, which ends the Node process | Every request is wrapped; errors answer 502 | (needs a live RPC; covered by code review) |
| faucet | RPC errors with a numeric `code` (e.g. -32002) were passed to `writeHead` as the HTTP status | Only 400/429/503 pass through; everything else is 502 | (as above) |
| faucet | The first X-Forwarded-For entry was trusted; with a proxy that appends, the client picks it | Use the last entry | "behind the proxy the address is the entry the proxy appended" |
| faucet | IPv6 clients could rotate through their /64 | Count IPv6 per /64 | "IPv6 addresses count per /64" |
| faucet | The state file was written in place; a crash mid-write left JSON the next start could not parse, which stops the faucet | Write to a temp file and rename | "the state file is replaced whole" |
| faucet | Expired wallet locks were never removed from the state file | Dropped at the day boundary | "expired wallet locks are dropped" |
| faucet | The claim queue had no bound | 503 once 20 claims are waiting | "a full queue answers 503" |
| api | `/api/positions` scanned every position account on every request | Cached with the other chain reads | `keeper/test/api.test.mjs` "positions are read from the chain once per cache window" |

## Before mainnet

1. **Upgrade authority**: move it to a multisig (e.g. Squads) with a timelock, or make the program immutable once it is reviewed (`solana program set-upgrade-authority --final`). Until then, every deposit trusts one key on one laptop.
2. **Admin key**: hardware wallet or multisig, not a file. Consider an admin-only `init_config` (check the caller is the program's upgrade authority) or deploy and initialise in one script with no gap.
3. **Keepers**: three keys on three machines run by different people or organisations, ideally with different RPC providers. Today one box holds all three.
4. **Collateral**: real USDC. There is no faucet and no mint authority on mainnet.
5. **Parameters**: `min_samples` 24 so a market opens on a full 24-hour window (`deploy/params.mainnet.example.json`); revisit the 10% vote tolerance (it is also the most one stolen keeper key can bias a sample by) and the 30% jump hold against real manipulation costs.
6. **Market count**: cap listings, or change how pool value is computed, before the number of markets approaches what fits in one LP transaction.
7. **Process isolation**: an unprivileged user, a dedicated box, a paid RPC endpoint, and rate limits in front of the API.
8. **An outside audit** of the program. This document is not one.
