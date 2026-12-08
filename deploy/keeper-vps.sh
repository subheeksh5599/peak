#!/usr/bin/env bash
# Ship the keeper to a Linux box and run it under pm2. Idempotent.
#
#   PEAK_HOST=root@<host> PEAK_RPC=<devnet rpc url> PEAK_API_PORT=<free port> PEAK_FAUCET_PORT=<free port> deploy/keeper-vps.sh
#
# Copies code (no node_modules, no target/), the three keeper keypairs from
# ~/.config/peak/ into /etc/peak/keys (0600), writes /etc/peak/keeper.env,
# installs production deps and (re)starts the `peak-keeper`, `peak-api` and `peak-faucet` pm2 apps.
set -euo pipefail
: "${PEAK_HOST:?set PEAK_HOST=root@<host>}"
: "${PEAK_RPC:?set PEAK_RPC to the cluster RPC url}"
: "${PEAK_API_PORT:?set PEAK_API_PORT to a free port on the host}"
: "${PEAK_FAUCET_PORT:?set PEAK_FAUCET_PORT to a free port on the host}"
TICK="${PEAK_TICK_SECS:-300}"
cd "$(dirname "$0")/.."
SSH="ssh -o BatchMode=yes -o ConnectTimeout=20"

$SSH "$PEAK_HOST" 'mkdir -p /opt/peak /etc/peak/keys /var/log/peak && chmod 700 /etc/peak /etc/peak/keys'
rsync -az --delete -e "$SSH" \
  --exclude node_modules --exclude target --exclude .git --exclude .anchor --exclude test-ledger --exclude '.env*' \
  package.json package-lock.json keeper scripts deploy "$PEAK_HOST":/opt/peak/
for k in keeper0 keeper1 keeper2 faucet; do
  $SSH "$PEAK_HOST" "umask 077; cat > /etc/peak/keys/$k.json" < "$HOME/.config/peak/$k.json"
done
$SSH "$PEAK_HOST" "umask 077; cat > /etc/peak/keeper.env" <<EOF
SOLANA_RPC_URL=$PEAK_RPC
PEAK_KEEPER_KEYS=/etc/peak/keys/keeper0.json,/etc/peak/keys/keeper1.json,/etc/peak/keys/keeper2.json
PEAK_TICK_SECS=$TICK
PEAK_LOG_FILE=/var/log/peak/keeper.jsonl
PEAK_EVENT_DISCOUNT_PCT=${PEAK_EVENT_DISCOUNT_PCT:-50}
PEAK_API_PORT=$PEAK_API_PORT
PEAK_API_CACHE_SECS=20
PEAK_DEPLOY_FILE=/opt/peak/deploy/devnet.json
PEAK_FAUCET_KEY=/etc/peak/keys/faucet.json
PEAK_FAUCET_PORT=$PEAK_FAUCET_PORT
PEAK_FAUCET_USDC=1000
PEAK_FAUCET_SOL=0.02
PEAK_FAUCET_DAILY_SOL=0.5
PEAK_FAUCET_PER_IP_PER_DAY=3
PEAK_FAUCET_STATE=/var/log/peak/faucet-state.json
PEAK_TRUST_PROXY=1
PEAK_BIND_HOST=127.0.0.1
EOF
# Daily rotation of the keeper log, 14 days kept. copytruncate because the
# keeper appends to the same path for its whole life; no compression and no
# dateext because keeper/src/logfile.mjs reads keeper.jsonl.1 .. .14 as plain text.
$SSH "$PEAK_HOST" 'cat > /etc/logrotate.d/peak <<"EOS"
/var/log/peak/keeper.jsonl {
	daily
	rotate 14
	copytruncate
	nocompress
	nodateext
	missingok
	notifempty
}
EOS
chmod 644 /etc/logrotate.d/peak
if logrotate -d /etc/logrotate.d/peak 2>&1 | grep -qi "^error"; then echo "logrotate rejected /etc/logrotate.d/peak" >&2; exit 1; fi'
$SSH "$PEAK_HOST" 'cat > /opt/peak/start-keeper.sh <<"EOS"
#!/bin/bash
set -a; . /etc/peak/keeper.env; set +a
cd /opt/peak
exec node keeper/src/run.mjs
EOS
cat > /opt/peak/start-api.sh <<"EOS"
#!/bin/bash
set -a; . /etc/peak/keeper.env; set +a
cd /opt/peak
exec node keeper/src/api.mjs
EOS
cat > /opt/peak/start-faucet.sh <<"EOS"
#!/bin/bash
set -a; . /etc/peak/keeper.env; set +a
cd /opt/peak
exec node keeper/src/faucet.mjs
EOS
chmod +x /opt/peak/start-keeper.sh /opt/peak/start-api.sh /opt/peak/start-faucet.sh
cd /opt/peak && npm ci --omit=dev --no-audit --no-fund >/dev/null
if pm2 describe peak-keeper >/dev/null 2>&1; then pm2 restart peak-keeper --update-env >/dev/null; else pm2 start /opt/peak/start-keeper.sh --name peak-keeper --interpreter bash --restart-delay 10000 >/dev/null; fi
if pm2 describe peak-api >/dev/null 2>&1; then pm2 restart peak-api --update-env >/dev/null; else pm2 start /opt/peak/start-api.sh --name peak-api --interpreter bash --restart-delay 10000 >/dev/null; fi
if pm2 describe peak-faucet >/dev/null 2>&1; then pm2 restart peak-faucet --update-env >/dev/null; else pm2 start /opt/peak/start-faucet.sh --name peak-faucet --interpreter bash --restart-delay 10000 >/dev/null; fi
pm2 save >/dev/null
sleep 20
pm2 describe peak-keeper | grep -E "status|restarts"
pm2 describe peak-api | grep -E "status|restarts"
pm2 describe peak-faucet | grep -E "status|restarts"
. /etc/peak/keeper.env; curl -s "127.0.0.1:$PEAK_API_PORT/api/health"; echo
curl -s "127.0.0.1:$PEAK_FAUCET_PORT/api/faucet"; echo
tail -n 5 /var/log/peak/keeper.jsonl | cut -c1-200'
