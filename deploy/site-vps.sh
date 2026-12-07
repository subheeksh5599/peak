#!/usr/bin/env bash
# Publish the static site (web/: landing at /, console at /app/) behind Caddy on the VPS. Idempotent.
#
#   PEAK_HOST=root@<host> PEAK_SITE_HOST=<hostname> deploy/site-vps.sh
#
# Rsyncs web/ to /opt/peak-web and makes sure /etc/caddy/Caddyfile holds the block from
# deploy/Caddyfile.peak (between "# BEGIN peak-site" / "# END peak-site"; other sites are never
# touched). The Caddyfile is backed up, the candidate validated, and Caddy reloaded only when
# the block changed. /api/faucet -> 127.0.0.1:$PEAK_FAUCET_PORT, /api/* -> 127.0.0.1:$PEAK_API_PORT.
set -euo pipefail
: "${PEAK_HOST:?set PEAK_HOST=root@<host>}"
SITE="${PEAK_SITE_HOST:-peak.187.127.137.136.sslip.io}"
API_PORT="${PEAK_API_PORT:-8799}"
FAUCET_PORT="${PEAK_FAUCET_PORT:-8792}"
cd "$(dirname "$0")/.."
SSH="ssh -o BatchMode=yes -o ConnectTimeout=20"
[ -f web/index.html ] && [ -f web/app/index.html ] || { echo "web/ is not built" >&2; exit 1; }

$SSH "$PEAK_HOST" 'mkdir -p /opt/peak-web'
rsync -az --delete -e "$SSH" web/ "$PEAK_HOST":/opt/peak-web/
# Caddy runs as its own user: everything must be world-readable (macOS rsync has no --chmod).
$SSH "$PEAK_HOST" 'chown -R root:root /opt/peak-web && chmod -R u=rwX,go=rX /opt/peak-web'

{
  echo "# BEGIN peak-site"
  grep -v '^#' deploy/Caddyfile.peak \
    | sed -e "s/peak\.187\.127\.137\.136\.sslip\.io/$SITE/" \
          -e "s/127\.0\.0\.1:8792/127.0.0.1:$FAUCET_PORT/" \
          -e "s/127\.0\.0\.1:8799/127.0.0.1:$API_PORT/"
  echo "# END peak-site"
} | $SSH "$PEAK_HOST" 'cat > /tmp/peak-site.caddy'

$SSH "$PEAK_HOST" 'bash -s' <<'EOS'
set -euo pipefail
CF=/etc/caddy/Caddyfile
NEW=$(mktemp /tmp/Caddyfile.peak-candidate.XXXXXX)
# Drop only our own previous block, then append the fresh one.
awk '/^# BEGIN peak-site$/{skip=1} !skip{print} /^# END peak-site$/{skip=0}' "$CF" > "$NEW"
printf '\n' >> "$NEW"
cat /tmp/peak-site.caddy >> "$NEW"
if cmp -s <(grep -v '^$' "$CF") <(grep -v '^$' "$NEW"); then
  echo "caddy: peak-site block unchanged"
else
  caddy validate --config "$NEW" --adapter caddyfile >/dev/null 2>&1 || { caddy validate --config "$NEW" --adapter caddyfile; echo "candidate invalid, Caddyfile left alone" >&2; exit 1; }
  BAK="$CF.bak.peak-site.$(date +%s)"
  cp -p "$CF" "$BAK"
  cat "$NEW" > "$CF"
  systemctl reload caddy
  echo "caddy: peak-site block installed (backup $BAK)"
fi
rm -f "$NEW" /tmp/peak-site.caddy
EOS
echo "https://$SITE/"
