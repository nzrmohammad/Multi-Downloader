FROM golang:1.24-bookworm AS builder

RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates git && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /src
RUN git clone --depth 1 https://github.com/eventure/hide.client.linux.git . && \
    CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/hide.me .

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      iproute2 \
      microsocks \
      tini && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir -p /opt/hide.me /config

COPY --from=builder /out/hide.me /opt/hide.me/hide.me
COPY --from=builder /src/CA.pem /opt/hide.me/CA.pem
COPY entrypoint.sh /entrypoint.sh

RUN sed -i 's/\r$//' /entrypoint.sh && \
    chmod +x /opt/hide.me/hide.me /entrypoint.sh

VOLUME ["/config"]
EXPOSE 1080

ENTRYPOINT ["/usr/bin/tini", "--", "/entrypoint.sh"]
