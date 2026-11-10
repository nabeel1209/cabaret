FROM golang:1.27-alpine AS build
WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 go build -trimpath -o /out/bitchord-jam .

FROM alpine:3.24
COPY --from=build /out/bitchord-jam /usr/local/bin/bitchord-jam
USER 65534:65534
EXPOSE 8000
ENTRYPOINT ["/usr/local/bin/bitchord-jam"]
