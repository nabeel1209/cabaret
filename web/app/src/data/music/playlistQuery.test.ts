import { QueryClient } from '@tanstack/react-query';
import { beforeEach, expect, it, vi } from 'vitest';
import { fetchPlaylist } from './api';
import { mapPlaylist } from './mappers';
import { playlistQuery } from './queries';

vi.mock('./api', () => ({ fetchPlaylist: vi.fn() }));

const id = 'VLtest';
const empty = mapPlaylist(id, {
  header: { type: 'MusicResponsiveHeader', title: { text: 'My playlist' } },
  items: [],
});

beforeEach(() => vi.resetAllMocks());

it('retries blank and empty responses for a Spotify import until the songs are available', async () => {
  const client = new QueryClient();
  const page = mapPlaylist(id, {
    header: { type: 'MusicResponsiveHeader', title: { text: 'My playlist' } },
    items: [{ type: 'MusicResponsiveListItem', id: 'test-song', title: 'Song', item_type: 'song' }],
  });
  vi.mocked(fetchPlaylist)
    .mockResolvedValueOnce({ page: { ...empty, title: '' }, more: null })
    .mockResolvedValueOnce({ page: empty, more: null })
    .mockResolvedValueOnce({ page, more: null });

  const data = await client.fetchInfiniteQuery({ ...playlistQuery(id, true), retry: 2, retryDelay: 0 });

  expect(data.pages[0]?.tracks).toMatchObject([{ videoId: 'test-song' }]);
  expect(fetchPlaylist).toHaveBeenCalledTimes(3);
});

it('keeps a genuinely empty playlist loadable outside the import flow', async () => {
  const client = new QueryClient();
  vi.mocked(fetchPlaylist).mockResolvedValue({ page: empty, more: null });

  const data = await client.fetchInfiniteQuery(playlistQuery(id));

  expect(data.pages[0]?.header).toBe(empty);
  expect(fetchPlaylist).toHaveBeenCalledTimes(1);
});
