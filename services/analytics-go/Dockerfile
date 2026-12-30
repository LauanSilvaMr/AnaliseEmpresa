# Multi-stage build reproduzível para o núcleo analítico Go (ADTIS V4)
FROM golang:1.25-bookworm AS build

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/analytics-go ./cmd/server

FROM debian:bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --no-create-home adtisgo

WORKDIR /app
COPY --from=build --chown=adtisgo:adtisgo /out/analytics-go /app/analytics-go

USER adtisgo
EXPOSE 3105

HEALTHCHECK --interval=20s --timeout=4s --start-period=10s --retries=3 \
  CMD ["/app/analytics-go", "--healthcheck"]

CMD ["/app/analytics-go"]
