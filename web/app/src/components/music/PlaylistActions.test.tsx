// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import * as api from '@/data/music/api';
import { mapPlaylist } from '@/data/music/mappers';
import { LibraryPlaylistCard, PlaylistActions } from './PlaylistActions';

afterEach(() => vi.unstubAllGlobals());

it('opens playlist options on right-click and checks ownership on demand', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const fetchPlaylist = vi.spyOn(api, 'fetchPlaylist').mockImplementation(async (id) => {
    const owned = id === 'VLPLowned';
    const page = mapPlaylist(id, {
      header: { type: 'MusicResponsiveHeader', title: { text: owned ? 'My playlist' : 'Saved playlist' } },
      items: [],
    });
    return { page: { ...page, owned, description: owned ? 'Current description' : null }, more: null };
  });
  const menu = () => document.querySelector('[role="menu"]');
  const open = (title: string) => host.querySelector<HTMLButtonElement>(`[aria-label="Options for ${title}"]`)!.click();

  try {
    await act(() => root.render(
      <QueryClientProvider client={new QueryClient()}>
        <ul>
          <LibraryPlaylistCard id="VLPLowned" title="My playlist"><span>My playlist</span></LibraryPlaylistCard>
          <LibraryPlaylistCard id="VLPLsaved" title="Saved playlist"><span>Saved playlist</span></LibraryPlaylistCard>
        </ul>
      </QueryClientProvider>,
    ));
    expect(fetchPlaylist).not.toHaveBeenCalled();

    const rightClick = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 40, clientY: 50 });
    await act(() => { host.querySelector('li span')!.dispatchEvent(rightClick); });
    expect(rightClick.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(menu()?.textContent).toContain('Edit Playlist'));
    expect(menu()?.textContent).toContain('Delete Playlist');
    const edit = [...menu()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find((item) => item.textContent === 'Edit Playlist')!;
    await act(() => edit.click());
    expect(host.querySelector('textarea')?.value).toBe('Current description');
    await act(() => host.querySelector<HTMLButtonElement>('dialog button[type="button"]')!.click());

    await act(() => open('Saved playlist'));
    await vi.waitFor(() => expect(menu()?.textContent).toContain('Only the owner can edit or delete'));
    expect(menu()?.querySelector('[role="menuitem"]')).toBeNull();
    expect(fetchPlaylist.mock.calls).toEqual([['VLPLowned'], ['VLPLsaved']]);
  } finally {
    await act(() => root.unmount());
    fetchPlaylist.mockRestore();
    host.remove();
  }
});

it('asks for confirmation and keeps the dialog open when deletion fails', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const onDelete = vi.fn().mockRejectedValueOnce(new Error('Delete failed')).mockResolvedValueOnce(undefined);
  const onDeleted = vi.fn();

  async function openDelete() {
    await act(() => host.querySelector<HTMLButtonElement>('[aria-label="Playlist options"]')!.click());
    const deleteItem = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')]
      .find((item) => item.textContent === 'Delete Playlist')!;
    await act(() => deleteItem.click());
  }

  try {
    await act(() => root.render(
      <QueryClientProvider client={new QueryClient()}>
        <PlaylistActions title="Test playlist" description={null} onEdit={vi.fn()} onDelete={onDelete} onDeleted={onDeleted} />
      </QueryClientProvider>,
    ));

    await openDelete();
    expect(onDelete).not.toHaveBeenCalled();
    await act(() => host.querySelector<HTMLButtonElement>('dialog button[type="button"]')!.click());
    expect(host.querySelector('dialog')).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();

    await openDelete();
    const confirm = host.querySelector<HTMLButtonElement>('dialog button[type="submit"]')!;
    await act(async () => {
      confirm.click();
      await vi.waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Couldn’t delete');
    expect(onDeleted).not.toHaveBeenCalled();

    await act(async () => {
      confirm.click();
      await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledOnce());
    });
    expect(host.querySelector('dialog')).toBeNull();
  } finally {
    await act(() => root.unmount());
    host.remove();
  }
});
