// @vitest-environment happy-dom

import type { Track } from '@/data/music/types';
import * as playerStore from '@/state/player';
import { partyPlayer, usePlayer } from '@/state/player';
import { expect, it, vi } from 'vitest';
import { clock, leaveParty, resumeSession, useParty } from './listenTogether';
import { EMPTY_PLAYBACK } from './models';
import { startPartySync, toPartyTrack } from './partySync';

it('sends queue edits, playlist playback, and skips through the shared session', async () => {
  const sent: Record<string, unknown>[] = [];
  let socket!: TestSocket;
  class TestSocket {
    static OPEN = 1;
    readyState = TestSocket.OPEN;
    onmessage?: (event: { data: string }) => void;
    constructor() {
      socket = this;
    }
    send(frame: string) {
      sent.push(JSON.parse(frame));
    }
    close() {}
    receive(frame: object) {
      this.onmessage?.({ data: JSON.stringify(frame) });
    }
  }
  vi.stubGlobal('WebSocket', TestSocket);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response()));
  sessionStorage.setItem('bitchord:party-session', JSON.stringify({ code: 'ABC123', token: 'test', server: 'https://party.example.test' }));
  const stop = startPartySync();
  const track = (videoId: string): Track => ({
    videoId, title: videoId, artists: [], album: null, durationSec: null,
    explicit: false, thumbnail: null, index: null, plays: null,
  });
  const a = track('first');
  const b = track('second');
  const c = track('third');
  const wire = [a, b, c].map((item) => toPartyTrack(item, 'user'));
  try {
    resumeSession();
    usePlayer.getState().addToQueue([a]);
    expect(sent).toHaveLength(0);
    expect(useParty.getState().error).toMatch(/Connecting to the party/);
    socket.receive({ type: 'welcome', supportsQueueStart: true, you: { memberId: 'host', isHost: true },
      party: { code: 'ABC123', playback: EMPTY_PLAYBACK } });
    usePlayer.getState().addToQueue([a]);
    expect(sent.at(-1)).toMatchObject({ action: 'queueAdd', tracks: [wire[0]] });
    expect(usePlayer.getState().index).toBe(-1);

    usePlayer.getState().playTracks([a, b, c], 1, { title: 'Playlist', type: 'playlist' });
    expect(sent.at(-1)).toMatchObject({ action: 'setQueue', queue: wire, queueIndex: 1, startPlayback: true });

    const contributed = { ...wire[2]!, queueEntryId: 3, addedBy: { memberId: 'guest', displayName: 'Guest' } };
    socket.receive({ type: 'queue', queue: { seq: 1, index: 1, items: [wire[0], wire[1], contributed] } });
    socket.receive({ type: 'state', playback: { ...EMPTY_PLAYBACK, seq: 1, queueSeq: 1, queueIndex: 1, track: wire[1] } });
    expect(usePlayer.getState().queue[2]?.partyTrack).toMatchObject(contributed);
    usePlayer.getState().playTrack(a, { title: 'Search', type: 'search' });
    expect(sent.at(-1)).toMatchObject({ action: 'setQueue', startPlayback: true, ifQueueSeq: 1 });
    const replacement = sent.at(-1)?.queue as Record<string, unknown>[];
    expect(replacement[1]?.queueEntryId).toBe(3);
    expect(replacement[1]).not.toHaveProperty('addedBy');

    usePlayer.getState().next();
    expect(sent.at(-1)).toMatchObject({ action: 'next', waitForReady: true });
    usePlayer.getState().previous();
    expect(sent.at(-1)).toMatchObject({ action: 'previous', waitForReady: true });

    usePlayer.getState().removeAt(2);
    expect(sent.at(-1)).toMatchObject({ action: 'queueRemove', index: 2, ifQueueSeq: 1 });
    usePlayer.getState().clearUpNext();
    expect(sent.at(-1)).toMatchObject({ action: 'queueClear', manualOnly: true, ifQueueSeq: 1 });
    usePlayer.getState().seek(2.5);
    expect(sent.at(-1)).toMatchObject({ action: 'seek', positionMs: 2500, ifPlaybackSeq: 1 });

    // Queue frames arrive before their matching playback cursor.
    socket.receive({ type: 'queue', queue: { seq: 2, index: 1, items: [wire[0], wire[1], wire[0]] } });
    const sentBeforeEdit = sent.length;
    usePlayer.getState().removeAt(2);
    expect(sent).toHaveLength(sentBeforeEdit);
    expect(useParty.getState().error).toMatch(/queue is updating/);

    // A slow load still prepares the next song at zero, even with an old
    // playhead on the audio element and a server clock that has moved on.
    const audio = { currentTime: 32, paused: true, seeking: false, readyState: 0 };
    vi.spyOn(playerStore, 'getAudio').mockReturnValue(audio as HTMLAudioElement);
    let finishLoading!: () => void;
    const load = vi.spyOn(partyPlayer, 'load').mockImplementation((entries, index) => {
      usePlayer.setState({ index, status: 'loading', queue: entries.map((entry, at) => ({ ...entry, entryId: String(at), source: null })) });
      return new Promise<void>((resolve) => { finishLoading = resolve; });
    });
    const seek = vi.spyOn(partyPlayer, 'seekTo').mockImplementation((seconds) => { audio.currentTime = seconds; });
    const play = vi.spyOn(partyPlayer, 'play').mockImplementation(() => { audio.paused = false; });
    const now = clock.nowMs();
    socket.receive({ type: 'pong', clientMs: now, serverMs: now });
    const prepared = { ...EMPTY_PLAYBACK, seq: 2, queueSeq: 2, queueIndex: 2, track: wire[0],
      pendingStartBy: 'host', anchorMs: now - 8000 };
    socket.receive({ type: 'state', playback: prepared });
    expect(load).toHaveBeenCalledWith(expect.any(Array), 2, 0, false);
    expect(sent.filter((frame) => frame.action === 'readyForSkip')).toHaveLength(0);
    expect(seek).not.toHaveBeenCalled();
    const sentWhileLoading = sent.length;
    usePlayer.getState().seek(5);
    expect(sent).toHaveLength(sentWhileLoading);
    usePlayer.getState().togglePlay();
    expect(sent.at(-1)).toMatchObject({ action: 'pause', ifPlaybackSeq: 2 });
    audio.currentTime = 0;
    vi.stubGlobal('HTMLMediaElement', { HAVE_FUTURE_DATA: 3 });
    audio.readyState = 3;
    usePlayer.setState({ status: 'paused' });
    finishLoading();
    await Promise.resolve();
    expect(sent.at(-1)).toMatchObject({ action: 'readyForSkip', ifPlaybackSeq: 2 });
    expect(play).not.toHaveBeenCalled();
    socket.receive({ type: 'state', playback: { ...prepared, seq: 3, pendingStartBy: null,
      isPlaying: true, anchorMs: clock.serverNowMs()! + 350 } });
    expect(play).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(play).toHaveBeenCalledOnce());
    expect(seek).not.toHaveBeenCalled();
    expect(audio.currentTime).toBe(0);
  } finally {
    await leaveParty();
    stop();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
