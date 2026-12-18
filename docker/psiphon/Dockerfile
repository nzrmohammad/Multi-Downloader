FROM golang:alpine AS builder

RUN apk add --no-cache git ca-certificates build-base

RUN git clone --depth 1 https://github.com/Psiphon-Labs/psiphon-tunnel-core.git /src

WORKDIR /src
RUN if [ -d vendor ]; then \
      CGO_ENABLED=0 GOOS=linux go build -mod=vendor -ldflags="-s -w" -o /usr/local/bin/psiphon-core ./ConsoleClient; \
    elif [ -f ConsoleClient/go.mod ]; then \
      cd ConsoleClient && GOPROXY=direct CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /usr/local/bin/psiphon-core .; \
    else \
      GOPROXY=direct CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o /usr/local/bin/psiphon-core ./ConsoleClient; \
    fi

FROM alpine:3.20

RUN apk add --no-cache ca-certificates tini jq

COPY --from=builder /usr/local/bin/psiphon-core /usr/local/bin/psiphon-core
COPY entrypoint.sh /entrypoint.sh
RUN chmod +x /entrypoint.sh && mkdir -p /config

VOLUME ["/config"]
EXPOSE 1080 8080

ENTRYPOINT ["/sbin/tini", "--", "/entrypoint.sh"]
