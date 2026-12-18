#!/bin/sh
set -eu

SOCKS_PORT="${PSIPHON_SOCKS_PORT:-1080}"
HTTP_PORT="${PSIPHON_HTTP_PORT:-8080}"
REGION="${PSIPHON_REGION:-}"
PROP_ID="${PSIPHON_PROPAGATION_ID:-FFFFFFFFFFFFFFFF}"
SPONSOR_ID="${PSIPHON_SPONSOR_ID:-FFFFFFFFFFFFFFFF}"

cat > /config/psiphon.config <<EOF
{
  "ListenInterface": "any",
  "LocalSocksProxyPort": ${SOCKS_PORT},
  "LocalHttpProxyPort": ${HTTP_PORT},
  "DataStoreDirectory": "/config",
  "PropagationChannelId": "${PROP_ID}",
  "SponsorId": "${SPONSOR_ID}",
  "EgressRegion": "${REGION}",
  "UseIndistinguishableTLS": true
}
EOF

exec /usr/local/bin/psiphon-core -config /config/psiphon.config
