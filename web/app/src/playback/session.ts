import type { QueueEntry } from './queue/timeline';

const STORAGE_KEY = 'bitchord:playback-session';

export interface PlaybackSession {
  queue: QueueEntry[];
  index: number;
  positionSec: number;
  shuffleOrder: Map<string, number> | null;
}

interface StoredSession extends Omit<PlaybackSession, 'shuffleOrder'> {
  version: 1;
  shuffleOrder: [string, number][] | null;
}

export function readPlaybackSession(): PlaybackSession | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as StoredSession | null;
    if (saved?.version !== 1 || !Array.isArray(saved.queue) || !Number.isInteger(saved.index) ||
        !saved.queue[saved.index] || !Number.isFinite(saved.positionSec) || saved.positionSec < 0) return null;
    if (!saved.queue.every((entry) =>
      typeof entry?.entryId === 'string' && !entry.partyTrack &&
      ['context', 'user', 'autoplay'].includes(entry.tier) &&
      typeof entry.track?.videoId === 'string' && !!entry.track.videoId &&
      typeof entry.track.title === 'string' && Array.isArray(entry.track.artists) &&
      entry.track.artists.every((artist: { name: string }) => typeof artist?.name === 'string'))) return null;

    return {
      queue: saved.queue,
      index: saved.index,
      positionSec: saved.positionSec,
      shuffleOrder: saved.shuffleOrder ? new Map(saved.shuffleOrder) : null,
    };
  } catch {
    return null;
  }
}

export function writePlaybackSession({ queue, index, positionSec, shuffleOrder }: PlaybackSession): boolean {
  try {
    const saved: StoredSession = { version: 1, queue, index, positionSec, shuffleOrder: shuffleOrder && [...shuffleOrder] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    return true;
  } catch {
    // Playback works when browser storage is unavailable or full.
    return false;
  }
}
