#!/usr/bin/env sh
# Verify host IP isolation and probe all 9 optional MediaPulse VPN/proxy sidecars from inside `worker`.
set -eu

HOST_IP="$(curl -fsS --max-time 6 https://ifconfig.me 2>/dev/null || echo 'UNREACHABLE')"
printf "Host IP: %s\n\n" "$HOST_IP"

probe() {
    name="$1"
    proxy="$2"
    out="$(docker compose exec -T worker curl -fsS --max-time 8 -x "$proxy" -w ' (%{time_total}s)' https://ifconfig.me 2>/dev/null || true)"
    if [ -n "$out" ]; then
        printf "  [OK]      %-12s %-28s -> %s\n" "$name" "$proxy" "$out"
    else
        printf "  [OFFLINE] %-12s %s\n" "$name" "$proxy"
    fi
}

probe "warp"       "socks5h://warp:1080"
probe "opera"      "http://opera-proxy:18080"
probe "psiphon"    "socks5h://psiphon:1080"
probe "windscribe" "http://windscribe:8888"
probe "nordvpn"    "http://nordvpn:8888"
probe "hideme"     "socks5h://hideme:1080"
probe "hideme-2"   "socks5h://hideme-2:1080"
probe "gluetun"    "http://gluetun:8888"
probe "gluetun-2"  "http://gluetun-2:8888"
