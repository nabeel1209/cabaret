FROM node:24-bookworm-slim

WORKDIR /app/mcp
COPY mcp/package.json mcp/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

COPY mcp/http.mjs mcp/httpHandler.mjs mcp/tools.mjs ./
COPY web/shared/src/moodPlaylist.mjs /app/web/shared/src/moodPlaylist.mjs

ENV MCP_HOST=0.0.0.0
EXPOSE 8012
USER node
CMD ["node", "http.mjs"]
