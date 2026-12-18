#!/bin/sh
set -eu

SOCKS_PORT="${PSIPHON_SOCKS_PORT:-1080}"
HTTP_PORT="${PSIPHON_HTTP_PORT:-8080}"
REGION="${PSIPHON_REGION:-}"
PROP_ID="${PSIPHON_PROPAGATION_ID:-FFFFFFFFFFFFFFFF}"
SPONSOR_ID="${PSIPHON_SPONSOR_ID:-FFFFFFFFFFFFFFFF}"
REMOTE_LIST_URL="${PSIPHON_REMOTE_SERVER_LIST_URL:-https://s3.amazonaws.com//psiphon/web/mjr4-p23r-puwl/server_list_compressed}"
REMOTE_LIST_KEY="${PSIPHON_REMOTE_SERVER_LIST_KEY:-MIICIDANBgkqhkiG9w0BAQEFAAOCAg0AMIICCAKCAgEAt7Ls+/39r+T6zNW7GiVpJfzq/xvL9SBH5rIFnk0RXYEYavax3WS6HOD35eTAqn8AniOwiH+DOkvgSKF2caqk/y1dfq47Pdymtwzp9ikpB1C5OfAysXzBiwVJlCdajBKvBZDerV1cMvRzCKvKwRmvDmHgphQQ7WfXIGbRbmmk6opMBh3roE42KcotLFtqp0RRwLtcBRNtCdsrVsjiI1Lqz/lH+T61sGjSjQ3CHMuZYSQJZo/KrvzgQXpkaCTdbObxHqb6/+i1qaVOfEsvjoiyzTxJADvSytVtcTjijhPEV6XskJVHE1Zgl+7rATr/pDQkw6DPCNBS1+Y6fy7GstZALQXwEDN/qhQI9kWkHijT8ns+i1vGg00Mk/6J75arLhqcodWsdeG/M/moWgqQAnlZAGVtJI1OgeF5fsPpXu4kctOfuZlGjVZXQNW34aOzm8r8S0eVZitPlbhcPiR4gT/aSMz/wd8lZlzZYsje/Jr8u/YtlwjjreZrGRmG8KMOzukV3lLmMppXFMvl4bxv6YFEmIuTsOhbLTwFgh7KYNjodLj/LsqRVfwz31PgWQFTEPICV7GCvgVlPRxnofqKSjgTWI4mxDhBpVcATvaoBl1L/6WLbFvBsoAUBItWwctO2xalKxF5szhGm8lccoc5MZr8kfE0uxMgsxz4er68iCID+rsCAQM=}"

mkdir -p /config
cd /config

cat > /config/psiphon.config <<EOF
{
  "ListenInterface": "any",
  "LocalSocksProxyPort": ${SOCKS_PORT},
  "LocalHttpProxyPort": ${HTTP_PORT},
  "DataRootDirectory": "/config",
  "PropagationChannelId": "${PROP_ID}",
  "SponsorId": "${SPONSOR_ID}",
  "RemoteServerListUrl": "${REMOTE_LIST_URL}",
  "RemoteServerListSignaturePublicKey": "${REMOTE_LIST_KEY}",
  "RemoteServerListDownloadFilename": "/config/remote_server_list",
  "ClientPlatform": "Linux_MediaPulse",
  "NetworkID": "mediapulse",
  "EgressRegion": "${REGION}",
  "UseIndistinguishableTLS": true,
  "EmitDiagnosticNotices": true
}
EOF

exec /usr/local/bin/psiphon-core -config /config/psiphon.config
