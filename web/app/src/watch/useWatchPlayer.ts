import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { watchPositionMs, youtubeVideoId, type WatchPlayback, type WatchRoomConnection } from './room';
import { loadYouTubePlayer, youtubeFrame, youtubePlayerError, YOUTUBE_STATE, type YouTubePlayer } from './youtube';

const DRIFT_SEC = 2;
const POLL_MS = 500;
const SEEK_INTERVAL_MS = 4_000;

interface PlayerStatus {
  ready: boolean;
  blocked: boolean;
  error: string | null;
  duration: number;
  position: number;
  pausedHere: boolean;
}

const loading: PlayerStatus = { ready: false, blocked: false, error: null, duration: 0, position: 0, pausedHere: false };

export function useWatchPlayer(
  playback: WatchPlayback,
  room: WatchRoomConnection,
  enabled: boolean,
  isHost: boolean,
  pending: boolean,
) {
  const mount = useRef<HTMLDivElement>(null);
  const reconcileNow = useRef<(force?: boolean) => void>(() => {});
  const [status, setStatus] = useState(loading);
  const [retryCount, setRetryCount] = useState(0);
  const current = useEffectEvent(() => ({ playback, enabled, isHost, pending }));
  const video = playback.videoId;

  useEffect(() => {
    const container = mount.current;
    if (!container || !video) return;
    const videoId = video;
    let active = true;
    let player: YouTubePlayer | null = null;
    let iframe: HTMLIFrameElement | null = null;
    let ready = false;
    let failed = false;
    let blocked = false;
    let visible = false;
    let followedSeq = -1;
    let finishSeq = -1;
    let inBounds = false;
    let lastSeek = -Infinity;
    let driftSamples = 0;
    let loadTimer: number | undefined;
    let anchorTimer: number | undefined;
    setStatus(loading);

    const showError = (error: string) => {
      if (!active) return;
      window.clearTimeout(loadTimer);
      failed = true;
      setStatus((previous) => ({ ...previous, ready: false, blocked: false, error }));
    };

    function reconcile(force = false) {
      if (!active || !player || !ready || failed) return;
      const state = current();
      const desired = state.playback;
      if (desired.videoId !== videoId) return;
      const now = room.clock.serverNowMs();
      const target = watchPositionMs(desired, now) / 1_000;
      const playerState = player.getPlayerState();
      const currentTime = player.getCurrentTime();
      const currentVideo = youtubeVideoId(player.getVideoUrl());
      const reportedDuration = currentVideo === videoId ? player.getDuration() : 0;
      const duration = Number.isFinite(reportedDuration) ? reportedDuration : 0;
      const boundedTarget = duration > 0 ? Math.min(target, duration) : target;
      const position = Math.floor(boundedTarget);
      const mayPlay = visible && document.visibilityState === 'visible' && state.enabled && now !== null;
      const pausedHere = mayPlay && desired.status === 'playing' && followedSeq === desired.seq && playerState === YOUTUBE_STATE.paused;
      setStatus((previous) => previous.duration === duration && previous.position === position && previous.pausedHere === pausedHere
        ? previous : { ...previous, duration, position, pausedHere });
      window.clearTimeout(anchorTimer);

      if (!mayPlay) {
        if (inBounds || playerState === YOUTUBE_STATE.playing || playerState === YOUTUBE_STATE.buffering) player.pauseVideo();
        inBounds = false;
        return;
      }

      const needsUpdate = !inBounds || followedSeq !== desired.seq || force;
      inBounds = true;
      if (desired.status === 'playing' && now < desired.anchorMs) {
        if (playerState === YOUTUBE_STATE.playing) player.pauseVideo();
        anchorTimer = window.setTimeout(reconcile, Math.max(1, desired.anchorMs - now));
        return;
      }

      if (desired.status === 'playing' && playerState === YOUTUBE_STATE.ended && duration > 0 && target >= duration - 1) {
        if (state.isHost && !state.pending && finishSeq !== desired.seq) {
          finishSeq = desired.seq;
          room.control({ action: 'finish', positionMs: Math.round(duration * 1_000) });
        }
        return;
      }

      if (needsUpdate) {
        followedSeq = desired.seq;
        driftSamples = 0;
        if (desired.status === 'playing') {
          if (blocked) return;
          if (currentVideo !== videoId || playerState === YOUTUBE_STATE.ended) {
            player.loadVideoById({ videoId, startSeconds: boundedTarget });
            return;
          }
          if (Math.abs(currentTime - boundedTarget) > 0.5) {
            player.seekTo(boundedTarget, true);
            lastSeek = performance.now();
          }
          player.playVideo();
        } else if (desired.status === 'ended' && playerState === YOUTUBE_STATE.ended) {
          return;
        } else if (playerState === YOUTUBE_STATE.paused || playerState === YOUTUBE_STATE.playing) {
          player.pauseVideo();
          if (currentVideo === videoId && Math.abs(currentTime - boundedTarget) > 0.5) player.seekTo(boundedTarget, true);
        } else {
          player.cueVideoById({ videoId, startSeconds: boundedTarget });
        }
        return;
      }

      const drifted = desired.status === 'playing' && playerState === YOUTUBE_STATE.playing
        && currentVideo === videoId && Math.abs(currentTime - boundedTarget) > DRIFT_SEC;
      driftSamples = drifted ? driftSamples + 1 : 0;
      if (driftSamples >= 2 && performance.now() - lastSeek >= SEEK_INTERVAL_MS) {
        player.seekTo(boundedTarget, true);
        lastSeek = performance.now();
        driftSamples = 0;
      }
    }

    reconcileNow.current = (force) => {
      if (force) {
        blocked = false;
        setStatus((previous) => ({ ...previous, blocked: false, pausedHere: false }));
      }
      reconcile(force);
    };

    const observer = new IntersectionObserver(([entry]) => {
      visible = !!entry && entry.intersectionRatio > 0.5;
      reconcile();
    }, { threshold: [0, 0.51] });
    observer.observe(container);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') room.resync();
      reconcile();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const poll = window.setInterval(reconcile, POLL_MS);

    void loadYouTubePlayer().then((api) => {
      if (!active) return;
      iframe = youtubeFrame(videoId);
      container.replaceChildren(iframe);
      loadTimer = window.setTimeout(() => showError('The YouTube player didn’t respond. Try again.'), 15_000);
      player = new api.Player(iframe, { events: {
        onReady: (event) => {
          if (!active || failed) return;
          window.clearTimeout(loadTimer);
          player = event.target;
          ready = true;
          setStatus((previous) => ({ ...previous, ready: true }));
          reconcile();
        },
        onStateChange: (event) => {
          if (!active) return;
          if (event.data === YOUTUBE_STATE.playing && blocked) {
            blocked = false;
            setStatus((previous) => ({ ...previous, blocked: false }));
          }
          reconcile();
        },
        onError: (event) => showError(youtubePlayerError(event.data)),
        onAutoplayBlocked: () => {
          if (!active || failed) return;
          blocked = true;
          setStatus((previous) => ({ ...previous, blocked: true }));
        },
      } });
    }).catch(() => showError('The YouTube player couldn’t load. Try again.'));

    return () => {
      active = false;
      reconcileNow.current = () => {};
      observer.disconnect();
      window.clearInterval(poll);
      window.clearTimeout(loadTimer);
      window.clearTimeout(anchorTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      player?.destroy();
      iframe?.remove();
    };
  }, [video, room, retryCount]);

  useEffect(() => { reconcileNow.current(); }, [playback, enabled, isHost, pending]);

  return {
    mount,
    status,
    sync: () => { room.resync(); reconcileNow.current(true); },
    retry: () => setRetryCount((count) => count + 1),
  };
}
