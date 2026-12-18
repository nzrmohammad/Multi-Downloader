FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tini && \
    rm -rf /var/lib/apt/lists/* && \
    ARCH="$(uname -m)" && \
    case "${ARCH}" in \
      x86_64|amd64) BIN_NAME="psiphon-tunnel-core-x86_64" ;; \
      aarch64|arm64) BIN_NAME="psiphon-tunnel-core-arm64" ;; \
      *) echo "Unsupported arch: ${ARCH}" && exit 1 ;; \
    esac && \
    curl -fsSL "https://github.com/Psiphon-Labs/psiphon-tunnel-core-binaries/raw/master/linux/${BIN_NAME}" -o /usr/local/bin/psiphon-core && \
    chmod +x /usr/local/bin/psiphon-core && \
    mkdir -p /config

COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh

VOLUME ["/config"]
EXPOSE 1080 8080

ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
