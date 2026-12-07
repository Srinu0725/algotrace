FROM golang:1.26.10 AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY cmd ./cmd
COPY internal ./internal
RUN CGO_ENABLED=0 go build -mod=mod -trimpath -o /algotrace ./cmd/server
FROM docker:29-cli
COPY --from=build /algotrace /usr/local/bin/algotrace
ENV ALGOTRACE_ADDR=0.0.0.0:8080
ENTRYPOINT ["/usr/local/bin/algotrace"]
