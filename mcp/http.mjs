import { createServer } from 'node:http';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createHttpHandler } from './httpHandler.mjs';

const host = process.env.MCP_HOST ?? '127.0.0.1';
const port = Number(process.env.MCP_PORT ?? 8012);
const handler = createHttpHandler();
const server = createServer({ requestTimeout: 15000, headersTimeout: 10000 }, toNodeHandler(handler));
server.listen(port, host, () => console.log(`Cabaret MCP listening on ${host}:${server.address().port}/mcp`));

function shutdown() {
  server.close();
  void handler.close();
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
