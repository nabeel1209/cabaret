// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { getBridge } from '@/extension/bridge';
import { matchToYouTube } from './api';
import { parseSpotifyPlaylistLink, previewSpotifyImport, readSpotifyImports, saveSpotifyImport } from './importPlaylist';
import type { Track } from '@/data/music/types';

vi.mock('@/extension/bridge', () => ({ getBridge: vi.fn() }));
vi.mock('./api', () => ({ SPOTIFY_MATCH_PARALLELISM: 6, matchToYouTube: vi.fn(), fetchSpotifyTracks: vi.fn() }));

const id = '37i9dQZF1DXcBWIGoYBM5M';
const track: Track = {
  videoId: 'matched', title: 'Song', artists: [], album: null, durationSec: 180,
  explicit: false, thumbnail: null, index: null, plays: null,
};

beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });

it('accepts Spotify playlist links and URIs and rejects other hosts and content', () => {
  expect(parseSpotifyPlaylistLink(` https://open.spotify.com/intl-id/playlist/${id}?si=abc `)).toBe(id);
  expect(parseSpotifyPlaylistLink(`spotify:playlist:${id}`)).toBe(id);
  expect(parseSpotifyPlaylistLink(`https://open.spotify.com.example.org/playlist/${id}`)).toBeNull();
  expect(parseSpotifyPlaylistLink(`https://open.spotify.com/album/${id}`)).toBeNull();
});

it('preserves repeated songs, reports misses and keeps only one local copy per playlist', async () => {
  const song = { id: 'song', title: 'Song', artist: 'Artist', album: null, durationMs: 180000, imageUrl: null };
  const missing = { ...song, id: 'missing', title: 'Missing' };
  const call = vi.fn().mockResolvedValue({ name: 'From Spotify', tracks: [song, missing, song], mayBeTruncated: false });
  vi.mocked(getBridge).mockReturnValue({ transport: 'external', call, subscribe: () => () => {} });
  vi.mocked(matchToYouTube).mockImplementation(async (input) => input.id === 'song' ? track : null);
  const progress = vi.fn();
  const preview = await previewSpotifyImport(id, false, new AbortController().signal, progress);
  expect(call).toHaveBeenCalledWith('spotify.publicPlaylist', { playlistId: id }, expect.any(Object));
  expect(preview.tracks).toEqual([track, track]);
  expect(preview.unmatched).toEqual([missing]);
  expect(matchToYouTube).toHaveBeenCalledTimes(2);
  expect(progress).toHaveBeenLastCalledWith(3, 3);
  saveSpotifyImport(preview);
  saveSpotifyImport({ ...preview, title: 'Updated' });
  expect(readSpotifyImports()).toEqual([{ id, title: 'Updated', tracks: [track, track] }]);
});
