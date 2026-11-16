import type { PublicSpotifyPlaylist, SpotifyTrack } from '@bitchord/shared/bridge';
import { config } from '@/config';
import type { Track } from '@/data/music/types';
import { getBridge } from '@/extension/bridge';
import { fetchSpotifyPlaylistInfo, fetchSpotifyTracks, matchToYouTube, SPOTIFY_MATCH_PARALLELISM } from './api';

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
  description?: string;
  tracks: Track[];
}

export interface ImportPreview extends ImportedPlaylist {
  unmatched: SpotifyTrack[];
  mayBeTruncated: boolean;
}

interface SpotifyImportAccess {
  publicImport: boolean;
  spotifySignedIn: boolean;
}

export const hasSpotifyImportServer = () => !!config.partyServerUrl.trim();

async function readPlaylistFromServer(id: string, signal: AbortSignal): Promise<PublicSpotifyPlaylist> {
  const server = config.partyServerUrl.trim().replace(/\/+$/, '');
  const response = await fetch(`${server}/api/spotify/playlists/${id}`, {
    credentials: 'omit',
    signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  }).catch(() => {
    signal.throwIfAborted();
    throw new Error('Could not reach the playlist import server. Try again later.');
  });
  const result = await response.json().catch(() => null);
  signal.throwIfAborted();
  if (!response.ok || typeof result?.name !== 'string' || !Array.isArray(result.tracks) || typeof result.mayBeTruncated !== 'boolean') {
    throw new Error(typeof result?.message === 'string' ? result.message : 'Public playlist import is unavailable on this server.');
  }
  return result as PublicSpotifyPlaylist;
}

async function readSpotifyPlaylist(
  id: string,
  { publicImport, spotifySignedIn }: SpotifyImportAccess,
  signal: AbortSignal,
): Promise<PublicSpotifyPlaylist> {
  const bridge = getBridge();
  if (!bridge) throw new Error('Install the BitChord extension to import playlists.');
  if (publicImport) {
    return bridge.call('spotify.publicPlaylist', { playlistId: id }, { timeoutMs: 20000, signal });
  }
  if (spotifySignedIn) {
    try {
      const info = await fetchSpotifyPlaylistInfo(id);
      signal.throwIfAborted();
      const tracks = await fetchSpotifyTracks(id, () => signal.throwIfAborted());
      if (tracks.length || !hasSpotifyImportServer()) return { name: info.name, tracks, mayBeTruncated: false };
    } catch (error) {
      signal.throwIfAborted();
      if (!hasSpotifyImportServer()) throw error;
    }
  }
  if (!hasSpotifyImportServer()) throw new Error('Connect Spotify to import playlists with this extension.');
  return readPlaylistFromServer(id, signal);
}

export async function previewSpotifyImport(
  id: string,
  access: SpotifyImportAccess,
  signal: AbortSignal,
  onProgress: (done: number, total: number) => void,
): Promise<ImportPreview> {
  const playlist = await readSpotifyPlaylist(id, access, signal);
  let { tracks, mayBeTruncated } = playlist;
  if (mayBeTruncated && access.publicImport && access.spotifySignedIn && !signal.aborted) {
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

export function saveSpotifyImport({ id, title, description, tracks }: ImportedPlaylist): ImportedPlaylist[] {
  const playlist = { id, title, description, tracks };
  return writeSpotifyImports([playlist, ...readSpotifyImports().filter((item) => item.id !== id)]);
}

export function updateSpotifyImport(id: string, edit: Pick<Partial<ImportedPlaylist>, 'title' | 'description'>): ImportedPlaylist[] {
  const playlists = readSpotifyImports();
  if (!playlists.some((item) => item.id === id)) throw new Error('This playlist is no longer saved in this browser.');
  return writeSpotifyImports(playlists.map((item) => item.id === id ? { ...item, ...edit } : item));
}

export function deleteSpotifyImport(id: string): ImportedPlaylist[] {
  return writeSpotifyImports(readSpotifyImports().filter((item) => item.id !== id));
}

function writeSpotifyImports(playlists: ImportedPlaylist[]): ImportedPlaylist[] {
  localStorage.setItem(SAVED_KEY, JSON.stringify(playlists));
  return playlists;
}
