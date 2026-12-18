FROM alpine:3.20

RUN apk add --no-cache ca-certificates curl tini && \
    ARCH="$(uname -m)" && \
    case "${ARCH}" in \
      x86_64|amd64) BIN_ARCH="amd64" ;; \
      aarch64|arm64) BIN_ARCH="arm64" ;; \
      *) echo "Unsupported arch: ${ARCH}" && exit 1 ;; \
    esac && \
    (curl -fsSL "https://github.com/Snawoot/opera-proxy/releases/latest/download/opera-proxy.linux-${BIN_ARCH}" -o /usr/local/bin/opera-proxy \
      || curl -fsSL "https://github.com/Alexey71/opera-proxy/releases/latest/download/opera-proxy.linux-${BIN_ARCH}" -o /usr/local/bin/opera-proxy) && \
    chmod +x /usr/local/bin/opera-proxy

EXPOSE 18080

ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/opera-proxy"]
CMD ["-bind-address=0.0.0.0:18080", "-country=EU"]
