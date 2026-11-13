import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { controlsLocked, msUntilStart, useParty } from '@/party/listenTogether';
import { usePlayer } from '@/state/player';

/** Both player layouts use the same permissions and scheduled start. */
export function usePlaybackControls() {
  const status = usePlayer((s) => s.status);
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const localNext = usePlayer((s) => s.index + 1 < s.queue.length || s.repeat !== 'off' || (s.autoplay && s.index >= 0));
  const { inParty, locked, live, pending, anchor, partyTrack, partyNext, partyPlaying } = useParty(useShallow((s) => ({
    inParty: !!s.code,
    locked: controlsLocked(s),
    live: s.connection === 'live',
    pending: !!s.playback.pendingStartBy,
    anchor: s.code && s.playback.isPlaying && s.clockSynced ? s.playback.anchorMs : null,
    partyTrack: !!s.playback.track,
    partyNext: s.playback.queueIndex + 1 < s.queue.items.length,
    partyPlaying: s.playback.isPlaying,
  })));
  const [elapsedAnchor, setElapsedAnchor] = useState<number | null>(null);
  useEffect(() => {
    if (anchor === null) return;
    const wait = msUntilStart();
    if (wait <= 0) return;
    const timer = setTimeout(() => setElapsedAnchor(anchor), Math.ceil(wait));
    return () => clearTimeout(timer);
  }, [anchor]);

  const playing = status === 'playing' || status === 'buffering';
  const starting = pending || (!playing && anchor !== null && elapsedAnchor !== anchor && msUntilStart() > 0);
  const canControl = live && !locked;
  const canToggleParty = partyTrack && (status !== 'loading' || pending || partyPlaying) &&
    (canControl || (locked && (!starting || status === 'error')));
  const message = !inParty || status === 'error' ? null : status === 'loading' ? 'Loading song…' : starting ? 'Starting together…' : null;

  return {
    playing: playing || (canControl && status !== 'error' && (starting || (status === 'loading' && partyPlaying))),
    canPlayPause: hasTrack && (!inParty || canToggleParty),
    canPrevious: inParty ? canControl && partyTrack : hasTrack,
    canNext: inParty ? canControl && partyNext : hasTrack && localNext,
    message,
  };
}
