import { describe, expect, it } from 'vitest';
import { watchCode, watchPositionMs, youtubeVideoId, type WatchPlayback } from './room';

describe('Watch Together links', () => {
  it('accepts single videos and Shorts while ignoring playlist and time parameters', () => {
    expect(youtubeVideoId('https://www.youtube.com/watch?v=M7lc1UVf-VE&list=anything&t=30s')).toBe('M7lc1UVf-VE');
    expect(youtubeVideoId('  https://youtu.be/M7lc1UVf-VE?si=test  ')).toBe('M7lc1UVf-VE');
    expect(youtubeVideoId('https://m.youtube.com/shorts/M7lc1UVf-VE')).toBe('M7lc1UVf-VE');
  });

  it('rejects lookalike hosts and unsupported video links', () => {
    for (const value of [
      'https://youtube.com.example.org/watch?v=M7lc1UVf-VE',
      'https://youtube.com@evil.example/watch?v=M7lc1UVf-VE',
      'https://youtu.be/M7lc1UVf-VE/another',
      'https://youtube.com/watch?v=invalid-id',
      'https://youtube.com/playlist?list=anything',
      'https://youtube.com/live/M7lc1UVf-VE',
    ]) expect(youtubeVideoId(value)).toBeNull();
  });

  it('normalizes a room code like the party server', () => {
    expect(watchCode('aO-L2kP')).toBe('A012KP');
    expect(watchCode('abc')).toBeNull();
  });
});

describe('Watch Together timeline', () => {
  const playback: WatchPlayback = { videoId: 'M7lc1UVf-VE', seq: 1, status: 'playing', anchorMs: 1_000, positionMs: 15_000 };
  it('waits for the scheduled anchor and catches up according to the server clock', () => {
    expect(watchPositionMs(playback, null)).toBe(15_000);
    expect(watchPositionMs(playback, 900)).toBe(15_000);
    expect(watchPositionMs(playback, 2_750)).toBe(16_750);
  });
  it('holds the playhead at a pause or finish', () => {
    expect(watchPositionMs({ ...playback, status: 'paused' }, 8_000)).toBe(15_000);
    expect(watchPositionMs({ ...playback, status: 'ended' }, 8_000)).toBe(15_000);
  });
});
