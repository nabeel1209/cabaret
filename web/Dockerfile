# syntax=docker/dockerfile:1
FROM node:24-bookworm-slim AS build
WORKDIR /src

COPY . .
RUN --mount=type=cache,target=/pnpm/store corepack enable pnpm && pnpm install --frozen-lockfile --store-dir /pnpm/store

ARG VITE_PARTY_SERVER_URL
ARG VITE_MCP_URL=/mcp
ARG VITE_SOURCE_CODE_URL
RUN pnpm build:site

FROM nginx:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /src/app/dist/ /usr/share/nginx/html/
