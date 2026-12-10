import { createMcpHandler, hostHeaderValidationResponse, originValidationResponse } from '@modelcontextprotocol/server';
import { bitChordOrigin, createServer } from './tools.mjs';

export function createHttpHandler(publicOrigin = process.env.BITCHORD_MCP_ORIGIN ?? bitChordOrigin.origin) {
  const hostnames = [new URL(publicOrigin).hostname, bitChordOrigin.hostname, 'localhost', '127.0.0.1', '[::1]'];
  const mcp = createMcpHandler(createServer, { maxRequestBodySize: 32 * 1024, maxSubscriptions: 0 });

  return {
    close: mcp.close,
    async fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === '/healthz' && request.method === 'GET') return new Response('ok');
      if (path !== '/mcp') return new Response('Not found', { status: 404 });
      return hostHeaderValidationResponse(request, hostnames) ??
        originValidationResponse(request, hostnames) ??
        mcp.fetch(request);
    },
  };
}
