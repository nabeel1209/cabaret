// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import type { Track } from '@/data/music/types';

const { load } = vi.hoisted(() => ({ load: vi.fn() }));

vi.mock('@/playback/youtube/engine', () => ({
  YouTubeEngine: class {
    constructor(private readonly audio: HTMLAudioElement) {}

    async load(videoId: string, options: { startSec: number; autoplay: boolean }) {
      load(videoId, options);
      this.audio.currentTime = options.startSec;
      Object.defineProperty(this.audio, 'paused', { configurable: true, value: !options.autoplay });
      if (options.autoplay) this.audio.dispatchEvent(new Event('playing'));
      return { videoId, durationSec: 180, thumbnails: [], format: 'test', stream: {}, client: null };
    }

    async stop() {}
  },
}));
vi.mock('@/playback/youtube/videoDeck', () => ({ followVideo: vi.fn() }));
vi.mock('@/extension/useExtension', () => ({
  extensionQueryKey: ['extension', 'detect'],
  useExtension: () => ({ state: 'present', extension: { info: { capabilities: ['yt'] } } }),
}));
vi.mock('@/data/music/queries', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/data/music/queries')>(),
  useYouTubeReady: () => ({ ready: true, missing: false }),
  useHome: () => ({ isError: true, error: new Error('Feed unavailable') }),
  useLibrary: () => ({}),
}));

const song = (videoId: string, title: string): Track => ({
  videoId, title, artists: [{ name: 'Test Artist', id: null }], album: null, durationSec: 180,
  explicit: false, thumbnail: null, index: null, plays: null,
});

async function openPlayer() {
  const { queryClient } = await import('@/lib/queryClient');
  const { extensionQueryKey } = await import('@/extension/useExtension');
  queryClient.setQueryData(extensionQueryKey, { info: { capabilities: ['yt'] } });
  return import('@/state/player');
}

it('restores the paused queue on reload and starts at the saved playhead from Home', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);

  try {
    const { usePlayer, getAudio } = await openPlayer();
    usePlayer.getState().setAutoplay(false);
    const tracks = [song('aaaaaaaaaaa', 'First'), song('bbbbbbbbbbb', 'Second'), song('ccccccccccc', 'Third')];
    const manual = song('ddddddddddd', 'Play Next');
    usePlayer.getState().playTracks(tracks, 1, { title: 'Test album', type: 'album' });
    await vi.waitFor(() => expect(usePlayer.getState().status).toBe('playing'));
    usePlayer.getState().playNext([manual]);
    expect(getAudio()).not.toBeNull();
    getAudio()!.currentTime = 77.25;
    window.dispatchEvent(new Event('pagehide'));
    load.mockClear();

    vi.resetModules();
    const restored = await openPlayer();
    const { default: HomePage } = await import('./HomePage');
    const state = restored.usePlayer.getState();
    expect(state.status).toBe('paused');
    expect(state.queue.map(({ track, tier }) => [track.title, tier])).toEqual([
      ['First', 'context'], ['Second', 'context'], ['Play Next', 'user'], ['Third', 'context'],
    ]);
    expect(state.index).toBe(1);
    expect(restored.getPlayhead()).toEqual({ sec: 77.25, paused: true });
    expect(load).not.toHaveBeenCalled();

    await act(() => root.render(<MemoryRouter><HomePage /></MemoryRouter>));
    const card = host.querySelector('[aria-label="Saved playback"]');
    expect(card?.textContent).toContain('Second');
    expect(card?.textContent).toContain('1:17 · 2 up next');
    const button = card?.querySelector('button');
    expect(button?.textContent).toContain('Continue Listening');
    await act(async () => {
      button!.click();
      await vi.waitFor(() => expect(restored.usePlayer.getState().status).toBe('playing'));
    });
    expect(load).toHaveBeenCalledExactlyOnceWith(tracks[1]!.videoId, expect.objectContaining({ startSec: 77.25, autoplay: true }));
    expect(restored.usePlayer.getState().queue[2]?.track.videoId).toBe(manual.videoId);
    expect(host.querySelector('[aria-label="Saved playback"]')).toBeNull();
  } finally {
    await act(() => root.unmount());
    host.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});

it('keeps the personal queue paused when a reloaded tab joins and leaves a party', async () => {
  vi.resetModules();
  localStorage.clear();
  load.mockClear();
  const first = song('aaaaaaaaaaa', 'First');
  const next = song('bbbbbbbbbbb', 'Next');
  const { asEntry } = await import('@/playback/queue/timeline');
  const { readPlaybackSession, writePlaybackSession } = await import('@/playback/session');
  const queue = [asEntry(first, 'context', null), asEntry(next, 'user', null)];
  writePlaybackSession({ queue, index: 0, positionSec: 34, shuffleOrder: null });

  const { usePlayer, getPlayhead } = await openPlayer();
  const { useParty } = await import('@/party/listenTogether');
  const { EMPTY_PLAYBACK } = await import('@/party/models');
  const { startPartySync, toPartyTrack } = await import('@/party/partySync');
  const idle = useParty.getState();
  const stop = startPartySync();
  const track = toPartyTrack(first, 'context');
  try {
    useParty.setState({
      code: 'ABC123', connection: 'live',
      playback: { ...EMPTY_PLAYBACK, seq: 1, queueSeq: 1, queueIndex: 0, track, positionMs: 98000 },
      queue: { seq: 1, index: 0, items: [track] },
    });
    await vi.waitFor(() => expect(getPlayhead()).toEqual({ sec: 98, paused: true }));
    expect(load).toHaveBeenCalledExactlyOnceWith(first.videoId, expect.objectContaining({ startSec: 98, autoplay: false }));
    expect(readPlaybackSession()).toMatchObject({ positionSec: 34, queue });

    useParty.setState(idle);
    expect(usePlayer.getState()).toMatchObject({ queue, status: 'paused' });
    expect(getPlayhead()).toEqual({ sec: 34, paused: true });
    expect(load).toHaveBeenCalledTimes(1);
  } finally {
    useParty.setState(idle);
    stop();
    localStorage.clear();
  }
});
