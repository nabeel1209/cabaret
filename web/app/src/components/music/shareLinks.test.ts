import { describe, expect, it } from 'vitest';
import { shareLinks } from './shareLinks';

describe('share links', () => {
  const origin = 'https://music.example.test';
  it.each(['song', 'video', 'episode'] as const)('opens a shared %s through the song route', (kind) => {
    expect(shareLinks({ kind, id: 'video-_123', title: 'Title' }, origin)).toEqual({
      app: `${origin}/song/video-_123`, youtube: 'https://music.youtube.com/watch?v=video-_123',
    });
  });
  it.each(['VLPL123', 'PL123'])('normalizes playlist %s only for YouTube', (id) => {
    expect(shareLinks({ kind: 'playlist', id, title: 'Playlist' }, origin)).toEqual({
      app: `${origin}/playlist/${id}`, youtube: 'https://music.youtube.com/playlist?list=PL123',
    });
  });
  it('keeps album and artist links on their corresponding pages', () => {
    expect(shareLinks({ kind: 'album', id: 'MPREb_album', title: '' }, origin)).toEqual({
      app: `${origin}/album/MPREb_album`, youtube: 'https://music.youtube.com/browse/MPREb_album',
    });
    expect(shareLinks({ kind: 'artist', id: 'UCartist', title: '' }, origin)).toEqual({
      app: `${origin}/artist/UCartist`, youtube: 'https://music.youtube.com/channel/UCartist',
    });
  });
  it('preserves browse parameters and encodes identifiers without adding query fields', () => {
    const links = shareLinks({ kind: 'browse', id: 'browse/id', params: 'a+b=&', title: '' }, origin);
    expect(links.app).toBe(`${origin}/browse/browse%2Fid?params=a%2Bb%3D%26`);
    expect(new URL(links.youtube).searchParams.get('params')).toBe('a+b=&');
    expect(shareLinks({ kind: 'song', id: 'abc&list=other', title: '' }, origin).youtube)
      .toBe('https://music.youtube.com/watch?v=abc%26list%3Dother');
  });
});
