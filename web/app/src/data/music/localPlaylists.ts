import { decodeMoodPlaylist, moodPlaylistPath, type MoodPlaylistImport, type MoodPlaylistTrack } from '@bitchord/shared/mood-playlist';
import { best, candidateOf } from '@/data/match/trackMatcher';
import { searchSongs } from './api';
import type { Track } from './types';

export const localPlaylistsKey = 'bitchord:local-playlists';
export const moodPlaylistPastePath = `${moodPlaylistPath}?import=1`;

export function parseMoodPlaylistLink(input: string): string | null {
  try {
    const url = new URL(input.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
        url.pathname !== moodPlaylistPath || !decodeMoodPlaylist(url.hash.slice(1))) return null;
    return `${moodPlaylistPath}${url.hash}`;
  } catch {
    return null;
  }
}

export interface LocalPlaylist {
  id: string;
  title: string;
  description: string;
  tracks: Track[];
}

export async function resolvePlaylist(playlist: MoodPlaylistImport, signal: AbortSignal, onProgress: (checked: number) => void) {
  const tracks: Track[] = [];
  const unmatched: MoodPlaylistTrack[] = [];
  const seen = new Set<string>();
  const batchSize = 4;
  let checked = 0;
  for (let start = 0; start < playlist.tracks.length; start += batchSize) {
    signal.throwIfAborted();
    const batch = playlist.tracks.slice(start, start + batchSize);
    const matches = await Promise.all(batch.map(async (song) => {
      const candidates = await searchSongs(`${song.title} ${song.artist}`, { anonymous: true });
      signal.throwIfAborted();
      const match = best(candidates.map((track) => ({ ...candidateOf(track), track })), song)?.track;
      onProgress(++checked);
      return match;
    }));
    signal.throwIfAborted();
    matches.forEach((match, index) => {
      if (!match) {
        unmatched.push(batch[index]!);
      } else if (!seen.has(match.videoId)) {
        seen.add(match.videoId);
        tracks.push(match);
      }
    });
  }
  return { tracks, unmatched };
}

export function readLocalPlaylists(): LocalPlaylist[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(localPlaylistsKey) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function writeLocalPlaylists(playlists: LocalPlaylist[]) {
  localStorage.setItem(localPlaylistsKey, JSON.stringify(playlists));
  return playlists;
}
