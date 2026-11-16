import { beforeEach, expect, it, vi } from 'vitest';
import { deletePlaylist, updatePlaylist } from './api';

const { execute } = vi.hoisted(() => ({ execute: vi.fn() }));
vi.mock('@/playback/youtube/innertube', () => ({
  getSignedInnertube: async () => ({ actions: { execute } }),
}));

beforeEach(() => execute.mockReset());

it('updates playlist details in one signed request and allows clearing the description', async () => {
  execute.mockResolvedValue({ success: true, data: { status: 'STATUS_SUCCEEDED' } });
  await updatePlaylist('VLPLtest', { title: 'New name', description: '' });

  expect(execute).toHaveBeenCalledExactlyOnceWith('/browse/edit_playlist', {
    playlistId: 'PLtest',
    client: 'YTMUSIC',
    actions: [
      { action: 'ACTION_SET_PLAYLIST_NAME', playlistName: 'New name' },
      { action: 'ACTION_SET_PLAYLIST_DESCRIPTION', playlistDescription: '' },
    ],
  });
});

it('reports a refused update even if its HTTP request succeeded', async () => {
  execute.mockResolvedValue({ success: true, data: { status: 'STATUS_FAILED' } });
  await expect(updatePlaylist('PLtest', { title: 'New name' })).rejects.toThrow('couldn’t update');
});

it('deletes the chosen playlist and reports an unsuccessful response', async () => {
  execute.mockResolvedValueOnce({ success: true, data: {} });
  execute.mockResolvedValueOnce({ success: false, data: {} });
  await expect(deletePlaylist('VLPLtest')).resolves.toBeUndefined();
  await expect(deletePlaylist('VLPLtest')).rejects.toThrow('couldn’t delete');
  expect(execute).toHaveBeenCalledWith('/playlist/delete', { playlistId: 'PLtest', client: 'YTMUSIC' });
});
