// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getBridge } from '@/extension/bridge';
import { fetchSpotifyPlaylistInfo, fetchSpotifyTracks, matchToYouTube } from './api';
import { deleteSpotifyImport, parseSpotifyPlaylistLink, previewSpotifyImport, readSpotifyImports, saveSpotifyImport, updateSpotifyImport } from './importPlaylist';
import type { Track } from '@/data/music/types';

vi.mock('@/config', () => ({ config: { partyServerUrl: 'https://bit-chord.test' } }));
vi.mock('@/extension/bridge', () => ({ getBridge: vi.fn() }));
vi.mock('./api', () => ({ SPOTIFY_MATCH_PARALLELISM: 6, matchToYouTube: vi.fn(), fetchSpotifyPlaylistInfo: vi.fn(), fetchSpotifyTracks: vi.fn() }));

const id = '37i9dQZF1DXcBWIGoYBM5M';
const track: Track = {
  videoId: 'matched', title: 'Song', artists: [], album: null, durationSec: 180,
  explicit: false, thumbnail: null, index: null, plays: null,
};
const song = { id: 'song', title: 'Song', artist: 'Artist', album: null, durationMs: 180000, imageUrl: null };

beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); });

it('accepts Spotify playlist links and URIs and rejects other hosts and content', () => {
  expect(parseSpotifyPlaylistLink(` https://open.spotify.com/intl-id/playlist/${id}?si=abc `)).toBe(id);
  expect(parseSpotifyPlaylistLink(`spotify:playlist:${id}`)).toBe(id);
  expect(parseSpotifyPlaylistLink(`https://open.spotify.com.example.org/playlist/${id}`)).toBeNull();
  expect(parseSpotifyPlaylistLink(`https://open.spotify.com/album/${id}`)).toBeNull();
});

it('preserves repeated songs, reports misses and keeps only one local copy per playlist', async () => {
  const missing = { ...song, id: 'missing', title: 'Missing' };
  const call = vi.fn().mockResolvedValue({ name: 'From Spotify', tracks: [song, missing, song], mayBeTruncated: false });
  vi.mocked(getBridge).mockReturnValue({ transport: 'external', call, subscribe: () => () => {} });
  vi.mocked(matchToYouTube).mockImplementation(async (input) => input.id === 'song' ? track : null);
  const progress = vi.fn();
  const preview = await previewSpotifyImport(id, { publicImport: true, spotifySignedIn: false }, new AbortController().signal, progress);
  expect(call).toHaveBeenCalledWith('spotify.publicPlaylist', { playlistId: id }, expect.any(Object));
  expect(preview.tracks).toEqual([track, track]);
  expect(preview.unmatched).toEqual([missing]);
  expect(matchToYouTube).toHaveBeenCalledTimes(2);
  expect(progress).toHaveBeenLastCalledWith(3, 3);
  saveSpotifyImport(preview);
  saveSpotifyImport({ ...preview, title: 'Updated' });
  expect(readSpotifyImports()).toEqual([{ id, title: 'Updated', tracks: [track, track] }]);
});

it('edits and deletes one saved playlist without changing its songs or other playlists', () => {
  const other = { id: 'other', title: 'Another playlist', tracks: [track] };
  saveSpotifyImport({ id, title: 'From Spotify', tracks: [track, track] });
  saveSpotifyImport(other);

  updateSpotifyImport(id, { title: 'New name', description: 'My description' });
  expect(readSpotifyImports()).toEqual([other, { id, title: 'New name', description: 'My description', tracks: [track, track] }]);

  deleteSpotifyImport(id);
  expect(readSpotifyImports()).toEqual([other]);
  expect(() => updateSpotifyImport(id, { title: 'Old name' })).toThrow();
});

it('uses the older Spotify playlist methods when connected', async () => {
  const call = vi.fn();
  vi.mocked(getBridge).mockReturnValue({ transport: 'external', call, subscribe: () => () => {} });
  vi.mocked(fetchSpotifyPlaylistInfo).mockResolvedValue({ name: 'Full playlist', owner: null, imageUrl: null, total: 1 });
  vi.mocked(fetchSpotifyTracks).mockResolvedValue([song]);
  vi.mocked(matchToYouTube).mockResolvedValue(track);

  const preview = await previewSpotifyImport(id, { publicImport: false, spotifySignedIn: true }, new AbortController().signal, vi.fn());

  expect(fetchSpotifyPlaylistInfo).toHaveBeenCalledWith(id);
  expect(fetchSpotifyTracks).toHaveBeenCalledWith(id, expect.any(Function));
  expect(call).not.toHaveBeenCalled();
  expect(preview).toMatchObject({ title: 'Full playlist', tracks: [track], mayBeTruncated: false });
});

it('uses the server with an older extension and no Spotify session', async () => {
  const call = vi.fn();
  vi.mocked(getBridge).mockReturnValue({ transport: 'external', call, subscribe: () => () => {} });
  vi.mocked(matchToYouTube).mockResolvedValue(track);
  const fetchPlaylist = vi.fn().mockResolvedValue(Response.json({ name: 'Public preview', tracks: [song], mayBeTruncated: true }));
  vi.stubGlobal('fetch', fetchPlaylist);

  const preview = await previewSpotifyImport(id, { publicImport: false, spotifySignedIn: false }, new AbortController().signal, vi.fn());

  expect(fetchPlaylist).toHaveBeenCalledWith(`https://bit-chord.test/api/spotify/playlists/${id}`, expect.objectContaining({ credentials: 'omit' }));
  expect(call).not.toHaveBeenCalled();
  expect(preview).toMatchObject({ title: 'Public preview', tracks: [track], mayBeTruncated: true });
});
