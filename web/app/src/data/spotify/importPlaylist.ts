import type { SpotifyTrack } from '@bitchord/shared/bridge';
import type { Track } from '@/data/music/types';
import { getBridge } from '@/extension/bridge';
import { fetchSpotifyTracks, matchToYouTube, SPOTIFY_MATCH_PARALLELISM } from './api';

const PLAYLIST_ID = /^[A-Za-z0-9]{22}$/;
const SAVED_KEY = 'bitchord:spotify-imports';

export function parseSpotifyPlaylistLink(input: string): string | null {
  const value = input.trim();
  const uri = /^spotify:playlist:([A-Za-z0-9]{22})(?:[?#].*)?$/.exec(value);
  if (uri) return uri[1]!;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.hostname !== 'open.spotify.com' ||
        url.username || url.password || url.port) return null;
    const id = /^\/(?:intl-[a-z-]+\/|embed\/)?playlist\/([^/]+)\/?$/i.exec(url.pathname)?.[1];
    return id && PLAYLIST_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export interface ImportedPlaylist {
  id: string;
  title: string;
  tracks: Track[];
}

export interface ImportPreview extends ImportedPlaylist {
  unmatched: SpotifyTrack[];
  mayBeTruncated: boolean;
}

export async function previewSpotifyImport(
  id: string,
  spotifySignedIn: boolean,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<ImportPreview> {
  const bridge = getBridge();
  if (!bridge) throw new Error('Install the BitChord extension to import playlists.');
  const playlist = await bridge.call('spotify.publicPlaylist', { playlistId: id }, { timeoutMs: 20000 });
  let { tracks, mayBeTruncated } = playlist;
  if (mayBeTruncated && spotifySignedIn && !signal.aborted) {
    try {
      const full = await fetchSpotifyTracks(id, () => signal.throwIfAborted());
      if (full.length >= tracks.length) {
        tracks = full;
        mayBeTruncated = false;
      }
    } catch {
      // The public preview is still available if Spotify refuses the remaining pages.
    }
  }
  signal.throwIfAborted();
  if (!tracks.length) throw new Error('This Spotify playlist has no importable songs.');

  let next = 0;
  let done = 0;
  const matches: (Track | null)[] = [];
  const pending = new Map<string, Promise<Track | null>>();
  const match = async () => {
    while (next < tracks.length) {
      signal.throwIfAborted();
      const index = next++;
      const track = tracks[index]!;
      let lookup = pending.get(track.id);
      if (!lookup) {
        lookup = matchToYouTube(track, true);
        pending.set(track.id, lookup);
      }
      matches[index] = await lookup;
      signal.throwIfAborted();
      onProgress(++done, tracks.length);
    }
  };
  onProgress(0, tracks.length);
  await Promise.all(Array.from({ length: Math.min(tracks.length, SPOTIFY_MATCH_PARALLELISM) }, match));
  return {
    id,
    title: playlist.name,
    tracks: matches.filter((track): track is Track => !!track),
    unmatched: tracks.filter((_, index) => !matches[index]),
    mayBeTruncated,
  };
}

export function readSpotifyImports(): ImportedPlaylist[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function saveSpotifyImport({ id, title, tracks }: ImportedPlaylist): ImportedPlaylist[] {
  const playlists = [{ id, title, tracks }, ...readSpotifyImports().filter((item) => item.id !== id)];
  localStorage.setItem(SAVED_KEY, JSON.stringify(playlists));
  return playlists;
}
