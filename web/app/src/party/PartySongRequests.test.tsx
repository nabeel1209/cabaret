// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { useMenuTrigger } from '@/components/Menu';
import { TrackMenu } from '@/components/music/TrackMenu';
import type { Track } from '@/data/music/types';
import { UpNext } from '@/shell/UpNext';
import { leaveParty, resumeSession, useParty } from './listenTogether';
import { EMPTY_PLAYBACK } from './models';
import { PartySongRequests } from './PartySongRequests';

vi.mock('@/data/music/queries', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/data/music/queries')>(),
  useSignedIn: () => false,
}));

const song: Track = {
  videoId: 'abcdefghijk', title: 'A song', artists: [{ name: 'Artist', id: null }], album: null,
  durationSec: 180, explicit: false, thumbnail: null, index: null, plays: null,
};

function SongOptions() {
  return <TrackMenu track={song} menu={useMenuTrigger()} />;
}

it('shows guest requests and lets the host review them directly in Up Next', async () => {
  const sent: Record<string, unknown>[] = [];
  let socket!: TestSocket;
  class TestSocket {
    static OPEN = 1;
    readyState = TestSocket.OPEN;
    onmessage?: (event: { data: string }) => void;
    constructor() { socket = this; }
    send(frame: string) { sent.push(JSON.parse(frame)); }
    close() {}
    receive(frame: object) { this.onmessage?.({ data: JSON.stringify(frame) }); }
  }
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('WebSocket', TestSocket);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response()));
  sessionStorage.setItem('bitchord:party-session', JSON.stringify({ code: 'ABC123', token: 'test', server: 'https://party.example.test' }));
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const client = new QueryClient();
  const sidebar = () => host.querySelector('[aria-label="Listen Together"]')!;
  const button = (label: string) => [...document.querySelectorAll('button')].find((element) => element.textContent?.trim() === label);
  const guest = { memberId: 'guest', displayName: 'Guest', isHost: false };
  const members = [guest, { memberId: 'host', displayName: 'Host', isHost: true }];
  const snapshot = { code: 'ABC123', hostOnlyControl: true, members, playback: EMPTY_PLAYBACK };
  const track = { videoId: song.videoId, title: song.title, artist: 'Artist', durationMs: 180000, fromAutoplay: false, thumbnailUrl: null };
  const otherRequest = { id: 8, track: { ...track, title: 'Another song' }, requestedBy: { memberId: 'another', displayName: 'Another guest' } };
  try {
    await act(() => {
      resumeSession();
      socket.receive({ type: 'welcome', you: guest, party: snapshot });
      root.render(
        <QueryClientProvider client={client}>
          <MemoryRouter>
            <SongOptions />
            <PartySongRequests />
            <UpNext />
          </MemoryRouter>
        </QueryClientProvider>,
      );
    });
    await act(() => host.querySelector<HTMLButtonElement>('[aria-label="More options for A song"]')!.click());
    expect(button('Request Song')).toBeUndefined();
    expect(sidebar().textContent).not.toContain('Song Requests');

    await act(() => socket.receive({ type: 'welcome', you: guest, party: snapshot, supportsSongRequests: true }));
    await act(() => useParty.setState({ clockSynced: true, roundTripMs: 42.599853515625 }));
    expect(sidebar().textContent).toContain('43 ms');
    expect(sidebar().textContent).not.toContain('42.599');
    expect(button('Add to Queue')).toBeUndefined();
    await act(() => button('Request Song')!.click());
    expect(sent.at(-1)).toEqual({ type: 'control', action: 'requestSong', track });

    await act(() => socket.receive({ type: 'members', members, songRequests: [{ id: 7, track, requestedBy: guest }, otherRequest] }));
    expect(button('Request sent')?.disabled).toBe(true);
    expect(sidebar().textContent).toContain('A song');
    expect(sidebar().textContent).toContain('Pending');
    expect(sidebar().textContent).not.toContain('Another song');
    expect(sidebar().querySelector('[aria-label^="Approve"]')).toBeNull();

    await act(() => {
      socket.receive({ type: 'songRequestResult', title: song.title, approved: false });
      socket.receive({ type: 'members', members, songRequests: [otherRequest] });
    });
    expect(sidebar().textContent).toContain('“A song” was dismissed by the host.');
    await act(() => host.querySelector<HTMLButtonElement>('[aria-label="More options for A song"]')!.click());

    await act(() => socket.receive({ type: 'welcome', you: members[1], supportsSongRequests: true,
      party: { ...snapshot, songRequests: [otherRequest] } }));
    expect(sidebar().textContent).toContain('From Another guest · Artist');
    expect(host.querySelector('h2')?.textContent).toBe('Song Requests');
    await act(() => sidebar().querySelector<HTMLButtonElement>('[aria-label="Approve Another song"]')!.click());
    expect(sent.at(-1)).toEqual({ type: 'control', action: 'approveSongRequest', requestId: 8 });
    await act(() => sidebar().querySelector<HTMLButtonElement>('[aria-label="Dismiss Another song"]')!.click());
    expect(sent.at(-1)).toEqual({ type: 'control', action: 'dismissSongRequest', requestId: 8 });
    await act(() => socket.receive({ type: 'members', songRequests: [] }));
    expect(sidebar().textContent).toContain('No pending requests.');
  } finally {
    await act(async () => { root.unmount(); await leaveParty(); });
    client.clear();
    host.remove();
    vi.unstubAllGlobals();
  }
});
