import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeMoodPlaylist, moodPlaylistPath } from '../web/shared/src/moodPlaylist.mjs';
import { createHttpHandler } from './httpHandler.mjs';

const endpoint = 'https://mcp.example.com/mcp';
const headers = {
  host: 'mcp.example.com',
  accept: 'application/json, text/event-stream',
  'content-type': 'application/json',
  'mcp-protocol-version': '2025-11-25',
};

async function readResult(response) {
  assert.equal(response.status, 200);
  if (response.headers.get('content-type')?.startsWith('application/json')) return (await response.json()).result;
  const message = (await response.text()).split('\n').find((line) => line.startsWith('data: '));
  return JSON.parse(message.slice(6)).result;
}

test('remote clients can initialize, list tools and create a playlist link without an account', async (t) => {
  const handler = createHttpHandler(endpoint);
  t.after(() => handler.close());
  const request = (method, id, params) => handler.fetch(new Request(endpoint, {
    method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', method, id, params }),
  }));

  const init = await readResult(await request('initialize', 1, {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1.0.0' },
  }));
  assert.equal(init.serverInfo.name, 'bit-chord');
  assert.equal((await request('notifications/initialized')).status, 202);
  const { tools } = await readResult(await request('tools/list', 2));
  assert.deepEqual(tools.map((tool) => tool.name), ['create_mood_playlist']);

  const tracks = Array.from({ length: 100 }, (_, index) => ({
    title: `夜の歌 ${index + 1}`, artist: 'Test artist',
  }));
  const createPlaylist = async (id, tracks) => readResult(await request('tools/call', id, {
    name: 'create_mood_playlist', arguments: { title: 'Rainy Night', mood: 'Quiet', tracks },
  }));
  const result = await createPlaylist(3, tracks);
  const url = new URL(result.structuredContent.importUrl);
  assert.equal(url.pathname, moodPlaylistPath);
  assert.notEqual(url.origin, new URL(endpoint).origin);
  assert.deepEqual(decodeMoodPlaylist(url.hash.slice(1)).tracks, tracks);

  const tooManyTracks = await createPlaylist(4, [...tracks, { title: 'Track 101', artist: 'Test artist' }]);
  assert.equal(tooManyTracks.isError, true);
  assert.match(tooManyTracks.content[0].text, /100/);

  const longTracks = tracks.map(({ title, artist }) => ({
    title: `${title} ${'x'.repeat(100)}`, artist: `${artist} ${'y'.repeat(100)}`,
  }));
  const longLink = await createPlaylist(5, longTracks);
  assert.equal(longLink.isError, true);
  assert.match(longLink.content[0].text, /import link is too long/);
});

test('the public endpoint rejects foreign browser origins and oversized requests', async (t) => {
  const handler = createHttpHandler(endpoint);
  t.after(() => handler.close());
  const ping = JSON.stringify({ jsonrpc: '2.0', method: 'ping', id: 1 });

  for (const invalidHeaders of [{ origin: 'https://unrelated.example' }, { host: 'unrelated.example' }]) {
    const denied = await handler.fetch(new Request(endpoint, {
      method: 'POST', headers: { ...headers, ...invalidHeaders }, body: ping,
    }));
    assert.equal(denied.status, 403);
  }

  const oversized = await handler.fetch(new Request(endpoint, {
    method: 'POST', headers, body: ping.padEnd(33000),
  }));
  assert.equal(oversized.status, 413);
});
