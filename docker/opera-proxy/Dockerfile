FROM golang:1.22-alpine AS builder

RUN apk add --no-cache git ca-certificates

RUN git clone --depth 1 https://github.com/Snawoot/opera-proxy.git /src \
    || git clone --depth 1 https://github.com/snawoot-proxies-forks/opera-proxy.git /src \
    || git clone --depth 1 https://github.com/Alexey71/opera-proxy.git /src

WORKDIR /src
RUN go mod download && ( \
    CGO_ENABLED=0 GOOS=linux go build -a -tags netgo -trimpath -ldflags="-s -w" -o /usr/local/bin/opera-proxy . \
    || CGO_ENABLED=0 GOOS=linux go build -a -tags netgo -trimpath -ldflags="-s -w" -o /usr/local/bin/opera-proxy ./cmd/opera-proxy \
)

FROM alpine:3.20

RUN apk add --no-cache ca-certificates tini

COPY --from=builder /usr/local/bin/opera-proxy /usr/local/bin/opera-proxy

EXPOSE 18080

ENTRYPOINT ["/sbin/tini", "--", "/usr/local/bin/opera-proxy"]
CMD ["-bind-address=0.0.0.0:18080", "-country=EU"]
