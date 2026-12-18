FROM golang:1.22-alpine AS builder

RUN apk add --no-cache git ca-certificates build-base

RUN git clone --depth 1 https://github.com/Psiphon-Labs/psiphon-tunnel-core.git /src
WORKDIR /src/ConsoleClient

RUN go mod download && CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /usr/local/bin/psiphon-core .

FROM alpine:3.20

RUN apk add --no-cache ca-certificates tini jq

COPY --from=builder /usr/local/bin/psiphon-core /usr/local/bin/psiphon-core
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /config

VOLUME ["/config"]
EXPOSE 1080 8080

ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]
