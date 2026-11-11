// @vitest-environment happy-dom

import type { Track } from '@/data/music/types';
import { usePlayer } from '@/state/player';
import { expect, it, vi } from 'vitest';
import { leaveParty, resumeSession, useParty } from './listenTogether';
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
    socket.receive({ type: 'welcome', supportsQueueStart: true, party: { code: 'ABC123', playback: EMPTY_PLAYBACK } });
    usePlayer.getState().addToQueue([a]);
    expect(sent.at(-1)).toMatchObject({ action: 'queueAdd', tracks: [wire[0]] });
    expect(usePlayer.getState().index).toBe(-1);

    usePlayer.getState().playTracks([a, b, c], 1, { title: 'Playlist', type: 'playlist' });
    expect(sent.at(-1)).toMatchObject({ action: 'setQueue', queue: wire, queueIndex: 1, startPlayback: true });

    socket.receive({ type: 'queue', queue: { seq: 1, index: 1, items: wire } });
    socket.receive({ type: 'state', playback: { ...EMPTY_PLAYBACK, seq: 1, queueSeq: 1, queueIndex: 1, track: wire[1] } });
    usePlayer.getState().next();
    expect(sent.at(-1)).toMatchObject({ action: 'next' });
    usePlayer.getState().previous();
    expect(sent.at(-1)).toMatchObject({ action: 'previous' });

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
  } finally {
    await leaveParty();
    stop();
    vi.unstubAllGlobals();
  }
});
