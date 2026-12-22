#!/bin/sh
set -eu

HIDE_BIN="/opt/hide.me/hide.me"
CA_FILE="${HIDEME_CA_FILE:-/opt/hide.me/CA.pem}"
TOKEN_FILE="${HIDEME_TOKEN_FILE:-/config/accessToken.txt}"
SERVER="${HIDEME_SERVER:-nl}"
SOCKS_PORT="${HIDEME_SOCKS_PORT:-1080}"
ALLOW_NETWORKS="${HIDEME_ALLOW_NETWORKS:-10.0.0.0/8,172.16.0.0/12,192.168.0.0/16}"
DNS_SERVERS="${HIDEME_DNS:-}"
IPV4_ONLY="${HIDEME_IPV4_ONLY:-true}"
RECONNECT_DELAY="${HIDEME_RECONNECT_DELAY:-5}"

VPN_PID=""
SOCKS_PID=""
STOPPING=0

stop_children() {
    STOPPING=1
    if [ -n "${SOCKS_PID}" ] && kill -0 "${SOCKS_PID}" 2>/dev/null; then
        kill "${SOCKS_PID}" 2>/dev/null || true
        wait "${SOCKS_PID}" 2>/dev/null || true
    fi
    SOCKS_PID=""
    if [ -n "${VPN_PID}" ] && kill -0 "${VPN_PID}" 2>/dev/null; then
        kill "${VPN_PID}" 2>/dev/null || true
        wait "${VPN_PID}" 2>/dev/null || true
    fi
    VPN_PID=""
}

trap 'stop_children; exit 0' TERM INT

mkdir -p /config
chmod 700 /config

# 1. Provision accessToken.txt from HIDEME_TOKEN or credentials (never logged)
if [ -n "${HIDEME_TOKEN:-}" ]; then
    printf '%s' "${HIDEME_TOKEN}" > "${TOKEN_FILE}"
    chmod 600 "${TOKEN_FILE}"
    echo "[hideme] Access token written from HIDEME_TOKEN."
elif [ ! -s "${TOKEN_FILE}" ]; then
    if [ -n "${HIDEME_USERNAME:-}" ] && [ -n "${HIDEME_PASSWORD:-}" ]; then
        echo "[hideme] Requesting access token from hide.me API..."
        "${HIDE_BIN}" \
            -ca "${CA_FILE}" \
            -t "${TOKEN_FILE}" \
            -u "${HIDEME_USERNAME}" \
            -P "${HIDEME_PASSWORD}" \
            token
        chmod 600 "${TOKEN_FILE}"
        echo "[hideme] Access token saved to ${TOKEN_FILE}."
    else
        echo "[hideme] ERROR: Missing credentials. Set HIDEME_TOKEN, or HIDEME_USERNAME + HIDEME_PASSWORD, or mount ${TOKEN_FILE}." >&2
        exit 1
    fi
fi

# 2. Build deterministic hide.me CLI arguments (allow Docker bridge subnets so worker can reach microsocks)
set -- -ca "${CA_FILE}" -t "${TOKEN_FILE}"
if [ -n "${ALLOW_NETWORKS}" ]; then
    set -- "$@" -s "${ALLOW_NETWORKS}"
fi
if [ -n "${DNS_SERVERS}" ]; then
    set -- "$@" -d "${DNS_SERVERS}"
fi
case "$(printf '%s' "${IPV4_ONLY}" | tr '[:upper:]' '[:lower:]')" in
    true|1|yes|on)
        set -- "$@" -4
        ;;
esac
set -- "$@" connect "${SERVER}"

# 3. Supervise hide.me + microsocks; stop microsocks immediately whenever VPN drops
while [ "${STOPPING}" -eq 0 ]; do
    echo "[hideme] Connecting to server '${SERVER}'..."
    "${HIDE_BIN}" "$@" &
    VPN_PID=$!

    # Wait briefly to verify hide.me did not exit immediately on config/auth error
    sleep 3
    if ! kill -0 "${VPN_PID}" 2>/dev/null; then
        wait "${VPN_PID}" 2>/dev/null || true
        VPN_PID=""
        if [ "${STOPPING}" -ne 0 ]; then
            break
        fi
        echo "[hideme] Tunnel exited early; retrying in ${RECONNECT_DELAY}s..." >&2
        sleep "${RECONNECT_DELAY}"
        continue
    fi

    echo "[hideme] Starting microsocks on 0.0.0.0:${SOCKS_PORT} (internal Docker bridge only)..."
    microsocks -i 0.0.0.0 -p "${SOCKS_PORT}" &
    SOCKS_PID=$!

    # Block until either hide.me or microsocks exits, then tear down the peer cleanly
    while kill -0 "${VPN_PID}" 2>/dev/null && kill -0 "${SOCKS_PID}" 2>/dev/null; do
        sleep 2
    done

    if [ -n "${SOCKS_PID}" ] && kill -0 "${SOCKS_PID}" 2>/dev/null; then
        kill "${SOCKS_PID}" 2>/dev/null || true
        wait "${SOCKS_PID}" 2>/dev/null || true
    fi
    SOCKS_PID=""
    if [ -n "${VPN_PID}" ] && kill -0 "${VPN_PID}" 2>/dev/null; then
        kill "${VPN_PID}" 2>/dev/null || true
        wait "${VPN_PID}" 2>/dev/null || true
    fi
    VPN_PID=""

    if [ "${STOPPING}" -eq 0 ]; then
        echo "[hideme] Connection dropped; reconnecting to '${SERVER}' in ${RECONNECT_DELAY}s..." >&2
        sleep "${RECONNECT_DELAY}"
    fi
done
