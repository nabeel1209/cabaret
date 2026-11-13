import type { Track } from '@/data/music/types';
import { BACK_RESTARTS_AFTER_SEC, type QueueEntry, type QueueTier } from '@/playback/queue/timeline';
import { getAudio, partyPlayer, setPartyHooks, usePlayer } from '@/state/player';
import { controlsLocked, MAX_UPCOMING, msUntilStart, party, partyPositionMs, useParty, type PartyState } from './listenTogether';
import type { PartyTrack } from './models';
import { autoplaySupplierId, partyQueueIndexOf, partyUpcomingAfter } from './queueReading';

/**
 * Makes the player obey the party, and the party obey this player: a port of
 * PartySync.kt.
 *
 * The two directions come through different doors (state/player.ts):
 * - outbound, shared actions send commands to the party server;
 * - inbound, [reconcile], writes through `partyPlayer`, which reports nothing,
 *   so nothing done here can come back as an intent.
 *
 * Following in time: a resume waits for the server's scheduled start, a new
 * control is landed on exactly, and drift between controls is corrected only
 * when it's real (twice in a row past 1.2 s, then left alone for 6 s).
 *
 * Not ported: losing audio focus to another app, which a browser tab doesn't
 * have. And the audio element's output latency can't be read (there's no
 * AudioContext in the player), so it isn't subtracted; it's the same few tens
 * of milliseconds on every device of one kind.
 */

const TICK_MS = 700;
const DRIFT_LIMIT_MS = 1_200;
const DRIFT_STRIKES = 2;
const DRIFT_COOLDOWN_MS = 6_000;
const PAUSED_TOLERANCE_MS = 400;
const ALIGN_TOLERANCE_MS = 120;
const MAX_HISTORY = 25;
/** Autoplay.MAX_QUEUED_AUTOPLAY. */
const MAX_QUEUED_AUTOPLAY = 10;
const QUEUE_ECHO_TIMEOUT_MS = 5_000;

// ---- Tracks across the boundary ----------------------------------------------------

export function toPartyTrack(track: Track, tier: QueueTier, playerDurationMs = 0): PartyTrack {
  return {
    videoId: track.videoId,
    title: track.title,
    artist: track.artists.map((a) => a.name).join(', '),
    thumbnailUrl: track.thumbnail,
    // The decoder's figure when there is one, else what the row claimed.
    durationMs: playerDurationMs > 0 ? Math.round(playerDurationMs) : track.durationSec ? track.durationSec * 1000 : null,
    fromAutoplay: tier === 'autoplay',
  };
}

export function fromPartyTrack(track: PartyTrack): Track {
  return {
    videoId: track.videoId,
    title: track.title,
    artists: track.artist ? [{ name: track.artist, id: null }] : [],
    album: null,
    durationSec: track.durationMs ? Math.round(track.durationMs / 1000) : null,
    explicit: false,
    thumbnail: track.thumbnailUrl,
    index: null,
    plays: null,
  };
}

const tierOf = (t: PartyTrack): 'user' | 'autoplay' => (t.fromAutoplay ? 'autoplay' : 'user');

function toQueueEntry(partyTrack: PartyTrack) {
  return { track: fromPartyTrack(partyTrack), tier: tierOf(partyTrack), partyTrack };
}

// ---- Reading the player -------------------------------------------------------------

function current() {
  const { queue, index } = usePlayer.getState();
  return index >= 0 ? (queue[index] ?? null) : null;
}

const positionMs = () => Math.max(0, (getAudio()?.currentTime ?? 0) * 1000);

/** Whether the player means to be playing: going, stalled, or loading a track it will start. */
function playWhenReady(): boolean {
  const { status } = usePlayer.getState();
  return status === 'playing' || status === 'buffering' || (status === 'loading' && loadingVideoId === null);
}

// ---- State --------------------------------------------------------------------------

let alignedSeq = -1;
let lastAnchorMs = 0;
let lastPositionMs = 0;
let lastTrackId: string | null = null;
let lastIsPlaying = false;
let loadingVideoId: string | null = null;
let partyLoadId = 0;
let locallyPaused = false;
let driftStrikes = 0;
let driftCooldownUntil = 0;
let startTimer: ReturnType<typeof setTimeout> | undefined;
let lastPartyCode: string | null = null;
let seedAttempted = false;
let endedPlaybackSeq: number | null = null;
let readyPlaybackSeq: number | null = null;
/** The personal queue, put back after the party (PartyPersonalQueueStash). */
let stash: { queue: ReturnType<typeof usePlayer.getState>['queue']; index: number; positionSec: number; wasPlaying: boolean } | null = null;

// ---- Outbound ------------------------------------------------------------------------

function startQueue(queue: QueueEntry[], index: number): void {
  if (controlsLocked()) return;
  const from = Math.max(0, index - MAX_HISTORY);
  party.startQueue(queue.slice(from, index + 1 + MAX_UPCOMING).map((entry) => toPartyTrack(entry.track, entry.tier)), index - from);
}

function playTrack(track: Track): void {
  const state = useParty.getState();
  if (controlsLocked(state)) return;
  const index = partyQueueIndexOf(state.queue, state.playback, state.playback.track?.videoId);
  const upcoming = state.queue.items.slice(index + 1).filter((item) => !item.fromAutoplay).slice(0, MAX_UPCOMING);
  party.startQueue([toPartyTrack(track, 'context'), ...upcoming], 0, 0, true, state.queue.seq);
}

function step(direction: 'next' | 'previous'): void {
  const state = useParty.getState();
  if (controlsLocked(state)) return;
  const index = state.playback.queueIndex;
  if (direction === 'next' ? index + 1 >= state.queue.items.length : !state.playback.track) return;
  const restart = direction === 'previous' && (index <= 0 || (partyPositionMs() ?? 0) > BACK_RESTARTS_AFTER_SEC * 1000);
  if (restart) {
    if (!state.playback.pendingStartBy) party.seek(0, state.playback.seq);
  } else {
    party.step(direction);
  }
}

function onEnded(): void {
  const state = useParty.getState();
  if (loadingVideoId || !state.playback.isPlaying || current()?.track.videoId !== state.playback.track?.videoId) return;
  endedPlaybackSeq = state.playback.seq;
  if (state.connection !== 'live' || controlsLocked(state) ||
      (!state.supportsQueueStart && autoplaySupplierId(state.members, state.hostOnlyControl) !== state.you?.memberId)) return;
  if (state.supportsQueueStart || state.playback.queueIndex + 1 < state.queue.items.length) party.next(endedPlaybackSeq, positionMs());
  else party.pause(positionMs(), endedPlaybackSeq);
}

/** The visible queue may briefly be one frame ahead of its playback cursor. */
function queueForEdit(): PartyState | null {
  const state = useParty.getState();
  if (controlsLocked(state)) return null;
  if (state.playback.queueSeq === state.queue.seq) return state;
  useParty.setState({ error: 'The party queue is updating. Try again in a moment.' });
  return null;
}

function removeAt(index: number): void {
  const state = queueForEdit();
  const track = state?.queue.items[index];
  if (!state || !track || index === state.playback.queueIndex ||
      track.videoId !== usePlayer.getState().queue[index]?.track.videoId) return;
  if (state.supportsQueueStart) {
    party.queueRemove(index, state.queue.seq);
  } else {
    const cursor = state.playback.queueIndex;
    party.setQueue(state.queue.items.filter((_, at) => at !== index), index < cursor ? cursor - 1 : cursor);
  }
}

function move(from: number, to: number): void {
  const state = queueForEdit();
  if (!state || from <= state.playback.queueIndex || to <= state.playback.queueIndex || from === to) return;
  const track = state.queue.items[from];
  const target = state.queue.items[to];
  const local = usePlayer.getState().queue;
  if (!track || !target || track.videoId !== local[from]?.track.videoId || target.videoId !== local[to]?.track.videoId) return;
  party.queueMove(from, to, track.videoId, state.queue.seq);
}

function clear(): void {
  const state = queueForEdit();
  if (!state) return;
  if (state.supportsQueueStart) {
    party.queueClear(state.queue.seq);
  } else {
    const cursor = state.playback.queueIndex;
    party.setQueue(state.queue.items.filter((track, at) => at <= cursor || track.fromAutoplay), cursor);
  }
}

function togglePartyPlayback(resuming: boolean, retry: boolean): void {
  const state = useParty.getState();
  if (!state.playback.track) return;
  const locked = controlsLocked(state);
  if (retry) {
    locallyPaused = false;
    if (!locked && !state.playback.isPlaying && !state.playback.pendingStartBy) party.play(undefined, state.playback.seq);
    load(state);
    return;
  }
  if (state.playback.pendingStartBy || (resuming && msUntilStart() > 0)) {
    if (!locked) party.pause(undefined, state.playback.seq);
    return;
  }
  if (!state.playback.isPlaying && loadingVideoId) return;
  if (locked) {
    locallyPaused = !resuming;
    if (!resuming) partyPlayer.pause();
    else if (state.playback.isPlaying) {
      const want = partyPositionMs();
      if (want !== null && state.clockSynced) partyPlayer.seekTo(want / 1000);
      partyPlayer.play();
    }
    return;
  }
  if (state.playback.isPlaying && resuming && usePlayer.getState().status !== 'loading' && !loadingVideoId) {
    // A browser may have blocked autoplay on this device. This gesture can start it.
    partyPlayer.play();
  } else if (state.playback.isPlaying) {
    party.pause(undefined, state.playback.seq);
  } else {
    party.play(undefined, state.playback.seq);
  }
}

// ---- Inbound -------------------------------------------------------------------------

function reconcile(): void {
  const state = useParty.getState();
  if (!state.code) {
    loadingVideoId = null;
    locallyPaused = false;
    lastAnchorMs = 0;
    lastPositionMs = 0;
    lastTrackId = null;
    lastIsPlaying = false;
    return;
  }
  if (locallyPaused && !controlsLocked(state)) locallyPaused = false;
  const target = state.playback;
  if (target.queueSeq !== state.queue.seq) return;
  const track = target.track;
  if (!track) return seedEmptyParty(state);

  const entry = current();
  if (entry?.track.videoId !== track.videoId) return load(state);
  reconcileQueue(state);
  if (loadingVideoId === track.videoId) return;
  if (usePlayer.getState().status === 'error') return;
  if (endedPlaybackSeq === target.seq && target.isPlaying) return;

  if (locallyPaused) {
    partyPlayer.pause();
    return;
  }

  if (!target.isPlaying) {
    if (playWhenReady()) partyPlayer.pause();
    const tolerance = target.pendingStartBy ? ALIGN_TOLERANCE_MS : PAUSED_TOLERANCE_MS;
    if (Math.abs(positionMs() - target.positionMs) > tolerance) partyPlayer.seekTo(target.positionMs / 1000);
    const audio = getAudio();
    if (target.pendingStartBy && target.pendingStartBy === state.you?.memberId &&
        state.connection === 'live' && state.clockSynced && !controlsLocked(state) && readyPlaybackSeq !== target.seq &&
        audio && audio.paused && !audio.seeking && audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
      readyPlaybackSeq = target.seq;
      party.readyForSkip(target.seq);
    }
    return;
  }
  // A playing party can't be joined in time without a measured clock.
  if (!state.clockSynced) return;

  const want = partyPositionMs();
  if (!playWhenReady()) {
    const wait = msUntilStart();
    if (wait > 0) {
      // Woken for the scheduled instant, not the next tick: late is what this avoids.
      clearTimeout(startTimer);
      startTimer = setTimeout(reconcile, wait);
      return;
    }
    if (want !== null && Math.abs(positionMs() - want) > ALIGN_TOLERANCE_MS) partyPlayer.seekTo(want / 1000);
    clearTimeout(startTimer);
    partyPlayer.play();
    alignedSeq = target.seq;
    return;
  }
  if (want === null) return;
  // Only a settled player can be measured.
  if (usePlayer.getState().status !== 'playing') {
    driftStrikes = 0;
    return;
  }

  const drift = positionMs() - want;
  if (target.seq !== alignedSeq) {
    // A control is landed on exactly, even by the device that sent it; a queue-only change isn't one.
    const anchorChanged =
      lastAnchorMs !== target.anchorMs || lastPositionMs !== target.positionMs || lastTrackId !== track.videoId || lastIsPlaying !== target.isPlaying;
    alignedSeq = target.seq;
    lastAnchorMs = target.anchorMs;
    lastPositionMs = target.positionMs;
    lastTrackId = track.videoId;
    lastIsPlaying = target.isPlaying;
    if (anchorChanged && Math.abs(drift) > ALIGN_TOLERANCE_MS) {
      partyPlayer.seekTo(want / 1000);
      return;
    }
  }
  if (Math.abs(drift) <= DRIFT_LIMIT_MS) {
    driftStrikes = 0;
    return;
  }
  // A seek costs a re-buffer; asked for twice in a row, then left alone to settle.
  const now = performance.now();
  if (now < driftCooldownUntil) return;
  if (++driftStrikes < DRIFT_STRIKES) return;
  driftStrikes = 0;
  driftCooldownUntil = now + DRIFT_COOLDOWN_MS;
  partyPlayer.seekTo(want / 1000);
}

/** The party's running order onto the player, at its position; started only if the party is going now. */
function load(state: PartyState): void {
  const track = state.playback.track;
  if (!track || loadingVideoId === track.videoId) return;
  loadingVideoId = track.videoId;
  const loadId = ++partyLoadId;
  // A not-found index plays the track alone, never queue[0].
  const at = partyQueueIndexOf(state.queue, state.playback, track.videoId);
  const items = at >= 0 ? state.queue.items : [track];
  const startMs = partyPositionMs() ?? state.playback.positionMs;
  const play = !locallyPaused && state.playback.isPlaying && state.clockSynced && msUntilStart() <= 0;
  void partyPlayer
    .load(items.map(toQueueEntry), Math.max(0, at), startMs / 1000, play)
    .finally(() => {
      if (loadId !== partyLoadId) return;
      loadingVideoId = null;
      reconcile();
    });
}

/** Keeps the player's queue and history in the party's order without reloading audio. */
function reconcileQueue(state: PartyState): void {
  const at = partyQueueIndexOf(state.queue, state.playback, state.playback.track?.videoId);
  if (at < 0) return;
  partyPlayer.setQueue(state.queue.items.map(toQueueEntry), at);
}

/** A new party plays nothing until someone presses something; the host hands it what's already playing. */
function seedEmptyParty(state: PartyState): void {
  if (state.connection !== 'live') return;
  if (state.you?.isHost !== true || !current() || state.queue.items.length) {
    partyPlayer.setQueue(state.queue.items.map(toQueueEntry), -1);
    return;
  }
  if (seedAttempted || usePlayer.getState().status === 'loading') return;
  const { queue, index } = usePlayer.getState();
  const first = Math.max(0, index - MAX_HISTORY);
  const items = queue.slice(first, index + 1 + MAX_UPCOMING).map((item) => toPartyTrack(item.track, item.tier));
  seedAttempted = true;
  party.startQueue(items, index - first, positionMs(), playWhenReady(), state.queue.seq, state.playback.seq);
}

function onEnteredParty(): void {
  const { queue, index, status } = usePlayer.getState();
  stash = { queue, index, positionSec: getAudio()?.currentTime ?? 0, wasPlaying: status === 'playing' };
  partyPlayer.cancelMix();
}

function onLeftParty(): void {
  loadingVideoId = null;
  const saved = stash;
  stash = null;
  if (saved) partyPlayer.restoreQueue(saved.queue, saved.index, saved.positionSec, saved.wasPlaying);
}

// ---- AutoPlay: one supplier for the whole party ------------------------------------------

let autoplaySeed: string | null = null;
let topping: Promise<void> | null = null;

/**
 * Tops the party up to 10 AutoPlay tracks after the playing one, from the
 * elected supplier only, counted against the server's queue (never the local
 * copy, which lags while reconcile is held off) and one batch at a time,
 * waiting for its echo: otherwise the same station went out twice.
 */
function maybeTopUpAutoplay(): void {
  const state = useParty.getState();
  const playing = state.playback.track;
  if (!state.code || state.connection !== 'live' || !playing || !state.playback.autoplayEnabled) return;
  if (autoplaySupplierId(state.members, state.hostOnlyControl) !== state.you?.memberId) return;
  if (partyQueueIndexOf(state.queue, state.playback, playing.videoId) < 0) return;
  const waiting = partyUpcomingAfter(state.queue, state.playback, playing.videoId);
  const needed = Math.min(MAX_UPCOMING - waiting.length, MAX_QUEUED_AUTOPLAY - waiting.filter((t) => t.fromAutoplay).length);
  if (needed <= 0 || autoplaySeed === playing.videoId || topping) return;
  autoplaySeed = playing.videoId;
  topping = (async () => {
    try {
      const [{ fetchRadio }, { extendStation }] = await Promise.all([import('@/data/music/api'), import('@/playback/queue/builder')]);
      const { candidates, seedIsVideo } = await fetchRadio(playing.videoId);
      const latest = useParty.getState();
      if (latest.code !== state.code || latest.playback.seq !== state.playback.seq ||
          !latest.playback.autoplayEnabled || latest.connection !== 'live' ||
          autoplaySupplierId(latest.members, latest.hostOnlyControl) !== latest.you?.memberId) {
        autoplaySeed = null;
        return;
      }
      const existing = [...usePlayer.getState().queue.map((e) => e.track), ...latest.queue.items.map(fromPartyTrack)];
      const extra = extendStation(existing, candidates, needed, seedIsVideo);
      const latestWaiting = partyUpcomingAfter(latest.queue, latest.playback, playing.videoId);
      const waitingIds = new Set(latestWaiting.map((t) => t.videoId));
      const fresh = extra.filter((t) => !waitingIds.has(t.videoId))
        .slice(0, Math.max(0, MAX_UPCOMING - latestWaiting.length));
      if (latestWaiting.length >= MAX_UPCOMING) autoplaySeed = null;
      if (!fresh.length) return;
      party.queueAdd(fresh.map((t) => toPartyTrack(t, 'autoplay')), false, latest.playback.seq);
      const added = fresh[0]!.videoId;
      const landed = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => (off(), resolve(false)), QUEUE_ECHO_TIMEOUT_MS);
        const off = useParty.subscribe((s) => {
          const sameParty = s.code === latest.code;
          if (!sameParty || s.queue.items.some((t) => t.videoId === added)) {
            clearTimeout(timer);
            off();
            resolve(sameParty);
          }
        });
      });
      // Refused (a full queue, a locked party): free the seed to try again.
      if (!landed) autoplaySeed = null;
    } catch {
      autoplaySeed = null;
    } finally {
      topping = null;
    }
  })();
}

// ---- Wiring ---------------------------------------------------------------------------

/** Starts following the party; returns the stop. Mounted once, in the shell. */
export function startPartySync(): () => void {
  setPartyHooks({
    togglePlay: togglePartyPlayback,
    seek: (seconds) => {
      const state = useParty.getState();
      if (state.playback.track && !state.playback.pendingStartBy && !controlsLocked(state)) party.seek(seconds * 1000, state.playback.seq);
    },
    inParty: () => !!useParty.getState().code,
    startQueue,
    playTrack,
    queueAdd: (tracks, playNext) => {
      if (tracks.length && !controlsLocked()) party.queueAdd(tracks.slice(0, MAX_UPCOMING).map((track) => toPartyTrack(track, 'user')), playNext);
    },
    step,
    removeAt,
    move,
    clear,
    jumpTo: (index) => {
      const state = queueForEdit();
      const track = state?.queue.items[index];
      if (state && track && track.videoId === usePlayer.getState().queue[index]?.track.videoId &&
          index !== state.playback.queueIndex) {
        party.setTrack(track, 0, true, index, state.queue.seq);
      }
    },
    onEnded,
  });
  let key = '';
  let wasLive = false;
  const off = useParty.subscribe((state) => {
    const next = `${state.playback.seq}|${state.queue.seq}|${state.playback.queueSeq}|${state.code}|${state.clockSynced}|${state.connection}`;
    if (next === key) return;
    key = next;
    if (state.code !== lastPartyCode) {
      const was = lastPartyCode !== null;
      lastPartyCode = state.code;
      endedPlaybackSeq = null;
      readyPlaybackSeq = null;
      seedAttempted = false;
      autoplaySeed = null;
      loadingVideoId = null;
      partyLoadId++;
      if (!was && state.code) onEnteredParty();
      else if (was && !state.code) onLeftParty();
    }
    const live = state.connection === 'live';
    if (!live) readyPlaybackSeq = null;
    const reconnectedAtEnd = !wasLive && live && endedPlaybackSeq === state.playback.seq;
    wasLive = live;
    if (reconnectedAtEnd) onEnded();
    reconcile();
    maybeTopUpAutoplay();
  });
  const tick = setInterval(() => {
    reconcile();
    maybeTopUpAutoplay();
  }, TICK_MS);
  return () => {
    off();
    clearInterval(tick);
    clearTimeout(startTimer);
    setPartyHooks(null);
  };
}
