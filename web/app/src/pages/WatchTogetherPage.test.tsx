// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router';
import { expect, it, vi } from 'vitest';
import { leaveWatchRoom, savedWatchSession } from '@/watch/room';
import WatchTogetherPage from './WatchTogetherPage';

const { sync } = vi.hoisted(() => ({ sync: vi.fn() }));
vi.mock('@/config', () => ({ config: { partyServerUrl: 'https://party.example.test' } }));
vi.mock('@/party/listenTogether', () => ({
  leaveParty: vi.fn(),
  useParty: Object.assign((select: (state: { code: null }) => boolean) => select({ code: null }), { getState: () => ({ code: null }) }),
}));
vi.mock('@/state/player', () => ({ pauseMusicForWatch: () => () => {} }));
vi.mock('@/watch/useWatchPlayer', () => ({
  useWatchPlayer: () => ({ mount: { current: null }, status: { ready: true, blocked: true, duration: 60, position: 0 }, sync }),
}));

it('joins from a signed-out invite and exposes shared playback only after host handoff', async () => {
  const code = 'ABC123';
  const guest = { memberId: 'guest', isHost: false, displayName: 'Jo', connected: true, joinedAtMs: 2 };
  const host = { memberId: 'host', isHost: true, displayName: 'Rani', connected: true, joinedAtMs: 1 };
  const playback = { videoId: 'M7lc1UVf-VE', status: 'paused', positionMs: 0, seq: 3, anchorMs: 0 };
  const party = { code, members: [host, guest], maxMembers: 5, playback };
  const sent: Record<string, unknown>[] = [];
  let socket: TestSocket;
  class TestSocket {
    static OPEN = 1;
    readonly readyState = TestSocket.OPEN;
    onmessage?: (event: { data: string }) => void;
    constructor(readonly url: string, readonly protocols: string[]) { socket = this; }
    receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
    send(frame: string) { sent.push(JSON.parse(frame)); }
    close() {}
  }

  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('WebSocket', TestSocket);
  const fetchRoom = vi.fn(async () => Response.json({ code, token: 'test-token', you: guest, party }));
  vi.stubGlobal('fetch', fetchRoom);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  const button = (label: string) => [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label);

  try {
    await act(() => root.render(<MemoryRouter initialEntries={[`/watch-together/${code}`]}>
      <Routes><Route path="/watch-together/:code" element={<WatchTogetherPage />} /></Routes>
    </MemoryRouter>));
    expect(container.textContent).toContain(`Join room ${code}`);
    await act(() => {
      const input = container.querySelector('input')!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Jo');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(() => button('Join room')!.click());
    expect(fetchRoom).toHaveBeenCalledWith(`https://party.example.test/api/watch-parties/${code}/join`, expect.objectContaining({ body: '{"displayName":"Jo"}' }));
    expect(socket!.url).toBe(`wss://party.example.test/ws/watch-parties/${code}`);
    expect(socket!.protocols).toEqual(['bitchord.v1', 'bitchord.token.test-token']);

    await act(() => {
      socket.receive({ type: 'welcome', you: guest, party });
      socket.receive({ type: 'pong', clientMs: sent.at(-1)?.clientMs, serverMs: Date.now() });
    });
    expect(container.textContent).toContain('Rani controls playback for the room.');
    expect(button('Play for everyone')).toBeUndefined();
    await act(() => button('Enable playback')!.click());
    expect(sync).toHaveBeenCalledOnce();

    await act(() => socket.receive({ type: 'members', maxMembers: 5, members: [{ ...guest, isHost: true }] }));
    await act(() => button('Play for everyone')!.click());
    expect(sent.at(-1)).toEqual({ type: 'control', action: 'play', ifPlaybackSeq: 3 });
    await act(() => socket.receive({ type: 'state', playback: { ...playback, status: 'playing', seq: 4 } }));
    expect(button('Pause for everyone')?.disabled).toBe(false);
  } finally {
    await act(() => root.unmount());
    const session = savedWatchSession();
    if (session) leaveWatchRoom(session);
    container.remove();
    vi.unstubAllGlobals();
  }
});
