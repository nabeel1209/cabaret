import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { encodeMoodPlaylist, moodPlaylistLimits, moodPlaylistPath } from '../web/shared/src/moodPlaylist.mjs';

export const bitChordOrigin = new URL(process.env.BITCHORD_WEB_ORIGIN ?? 'https://music.beel.my.id');
if (!['http:', 'https:'].includes(bitChordOrigin.protocol) || bitChordOrigin.username || bitChordOrigin.password) {
  throw new Error('BITCHORD_WEB_ORIGIN must be an HTTP(S) origin.');
}

export function createServer() {
  const server = new McpServer({ name: 'bit-chord', title: 'Cabaret Playlist MCP', version: '1.0.0' }, {
    instructions: 'For a Cabaret mood playlist, curate well-known songs with accurate titles and credited artists based on the user’s mood, preferences, and requested length. Call create_mood_playlist in listening order and share its exact import link. In Cabaret, the user can find matching songs and save the preview in their browser or to their connected YouTube Music account.',
  });
  server.registerTool('create_mood_playlist', {
    description: 'Make a Cabaret import link for an ordered mood playlist. No YouTube login is needed. Cabaret matches titles and artists when the user opens the link.',
    inputSchema: z.object({
      title: z.string().trim().min(1).max(moodPlaylistLimits.title),
      mood: z.string().trim().min(1).max(moodPlaylistLimits.mood),
      tracks: z.array(z.object({
        title: z.string().trim().min(1).max(moodPlaylistLimits.trackText),
        artist: z.string().trim().min(1).max(moodPlaylistLimits.trackText),
      })).min(1).max(moodPlaylistLimits.tracks),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ title, mood, tracks }) => {
    const seen = new Set();
    const uniqueTracks = tracks.filter((track) => {
      const key = JSON.stringify([track.title, track.artist]).normalize('NFKC').toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const url = new URL(moodPlaylistPath, bitChordOrigin);
    url.hash = encodeMoodPlaylist({ id: randomUUID(), title, mood, tracks: uniqueTracks });
    return {
      content: [{ type: 'text', text: `[Open playlist in Cabaret](${url.href})\nPlaylist: ${title}\nSongs to match: ${uniqueTracks.length}` }],
      structuredContent: { importUrl: url.href, title, trackCount: uniqueTracks.length },
    };
  });
  return server;
}
