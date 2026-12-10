import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';
import { serveStdio, StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { decodeMoodPlaylist, moodPlaylistPath } from '../web/shared/src/moodPlaylist.mjs';
import { createServer } from './tools.mjs';

test('a stdio client can discover the tools, validate input, and receive a playlist link', { timeout: 5000 }, async (t) => {
  const input = new PassThrough();
  const output = new PassThrough();
  const stdout = createInterface({ input: output });
  const server = serveStdio(createServer, { transport: new StdioServerTransport(input, output) });
  t.after(async () => {
    await server.close();
    stdout.close();
    input.destroy();
    output.destroy();
  });

  async function request(id, method, params) {
    const response = once(stdout, 'line');
    input.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    const [line] = await response;
    const message = JSON.parse(line);
    assert.equal(message.id, id);
    return message;
  }

  const connected = await request(1, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'test', version: '1.0.0' },
  });
  assert.equal(connected.result.serverInfo.name, 'bit-chord');
  input.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const { result: { tools } } = await request(2, 'tools/list');
  assert.deepEqual(tools.map((tool) => tool.name), ['create_mood_playlist']);

  const invalid = await request(3, 'tools/call', {
    name: 'create_mood_playlist',
    arguments: { title: 'Hujan malam', mood: 'tenang', tracks: [] },
  });
  assert.ok(invalid.result?.isError || invalid.error?.code === -32602);

  const song = { title: '夜に駆ける', artist: 'YOASOBI' };
  const created = await request(4, 'tools/call', {
    name: 'create_mood_playlist',
    arguments: { title: 'Hujan malam 🌧️', mood: 'tenang', tracks: [song, song] },
  });
  const { importUrl, trackCount } = created.result.structuredContent;
  const url = new URL(importUrl);
  assert.equal(trackCount, 1);
  assert.equal(url.pathname, moodPlaylistPath);
  assert.equal(url.search, '');
  const playlist = decodeMoodPlaylist(url.hash.slice(1));
  assert.equal(playlist.title, 'Hujan malam 🌧️');
  assert.equal(playlist.mood, 'tenang');
  assert.deepEqual(playlist.tracks, [song]);
  assert.equal(decodeMoodPlaylist('broken-link'), null);
});
