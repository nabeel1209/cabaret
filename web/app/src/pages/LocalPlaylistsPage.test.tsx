// @vitest-environment happy-dom
import { encodeMoodPlaylist, moodPlaylistPath } from '@bitchord/shared/mood-playlist';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import * as api from '@/data/music/api';
import { readLocalPlaylists } from '@/data/music/localPlaylists';
import * as queries from '@/data/music/queries';
import type { Track } from '@/data/music/types';
import LocalPlaylistsPage from './LocalPlaylistsPage';

vi.mock('@/extension/useExtension', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/extension/useExtension')>(),
  useExtension: () => ({ state: 'present', extension: { info: { capabilities: ['yt'] } } }),
}));

it('offers both saves in the import preview and can save directly to the connected YouTube channel', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const client = new QueryClient();
  const song = { title: 'Rehat', artist: 'Kunto Aji' };
  const track: Track = {
    videoId: 'abcdefghijk',
    title: song.title,
    artists: [{ name: song.artist, id: null }],
    album: null, durationSec: 183, explicit: false, thumbnail: null, index: null, plays: null,
  };
  let finishLastSearch!: (tracks: Track[]) => void;
  const lastSearch = new Promise<Track[]>((resolve) => { finishLastSearch = resolve; });
  const search = vi.spyOn(api, 'searchSongs').mockImplementation(async (query) =>
    query.startsWith(song.title) ? [track] : lastSearch);
  const signedWrite = vi.spyOn(api, 'createPlaylist').mockResolvedValue('PLtest');
  const signedIn = vi.spyOn(queries, 'useSignedIn').mockReturnValue(false);
  const importUrl = `${moodPlaylistPath}#${encodeMoodPlaylist({
    id: '3e5c1bc2-84b1-4dca-aa66-313786ab216f',
    title: 'Hujan malam',
    mood: 'Tenang',
    tracks: [song, { title: 'Missing song', artist: 'Another artist' }],
  })}`;
  const render = (path: string) => root.render(
    <QueryClientProvider client={client}>
      <MemoryRouter key={path} initialEntries={[path]}>
        <LocalPlaylistsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const button = (label: string) => [...host.querySelectorAll('button')].find((item) => item.textContent === label);

  try {
    await act(() => render(`${moodPlaylistPath}?import=1`));
    const link = host.querySelector<HTMLInputElement>('#mcp-playlist-link')!;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    async function pasteAndOpen(value: string) {
      await act(() => {
        setValue.call(link, value);
        link.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await act(() => button('Open Playlist')!.click());
    }
    await pasteAndOpen('https://music.beel.my.id/mcp');
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Paste the playlist link returned by Cabaret MCP');
    await pasteAndOpen(`https://music.beel.my.id${importUrl}`);
    expect(search).not.toHaveBeenCalled();
    await act(() => button('Find Songs')!.click());
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(search.mock.calls).toEqual([
      ['Rehat Kunto Aji', { anonymous: true }],
      ['Missing song Another artist', { anonymous: true }],
    ]);
    const progress = host.querySelector('progress');
    expect(progress?.value).toBe(1);
    expect(progress?.max).toBe(2);
    expect(host.textContent).toContain('Checked 1 of 2 songs');
    await act(async () => {
      finishLastSearch([]);
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(host.querySelector('progress')).toBeNull();
    expect(host.textContent).toContain('1 song could not be matched');
    expect(button('Play')).toBeDefined();
    expect(readLocalPlaylists()).toEqual([]);

    await act(() => button('Save to YouTube Music')!.click());
    expect(host.textContent).toContain('Connect YouTube Music from the Cabaret sidebar');
    expect(signedWrite).not.toHaveBeenCalled();
    expect(button('Save in This Browser')).toBeDefined();

    signedIn.mockReturnValue(true);
    await act(() => render(importUrl));
    await act(async () => {
      button('Save to YouTube Music')!.click();
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(signedWrite).toHaveBeenCalledExactlyOnceWith('Hujan malam', [track.videoId], 'Tenang');
    expect(host.querySelector('a[href="https://music.youtube.com/playlist?list=PLtest"]')?.textContent).toContain('Open in YouTube Music');
    expect(readLocalPlaylists()).toEqual([]);

    await act(() => button('Save in This Browser')!.click());
    expect(readLocalPlaylists()[0]?.tracks).toEqual([track]);
    await act(() => render(moodPlaylistPath));
    const saved = host.querySelector<HTMLAnchorElement>('a[href*="saved="][aria-label="Hujan malam"]');
    expect(saved).not.toBeNull();
    await act(() => saved!.click());
    expect(host.textContent).toContain('Saved in this browser');
    expect(button('Save to YouTube Music')).toBeDefined();
    expect(search).toHaveBeenCalledTimes(2);
  } finally {
    await act(() => root.unmount());
    client.clear();
    localStorage.clear();
    search.mockRestore();
    signedWrite.mockRestore();
    signedIn.mockRestore();
    host.remove();
    vi.unstubAllGlobals();
  }
});
