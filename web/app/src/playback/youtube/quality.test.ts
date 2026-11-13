import { describe, expect, it } from 'vitest';
import { selectYouTubeVariant } from './quality';

const variants = [
  { originalAudioId: '251', bandwidth: 155_000, audioCodec: 'opus', active: true },
  { originalAudioId: '250', bandwidth: 76_000, audioCodec: 'opus', active: false },
  { originalAudioId: '249', bandwidth: 55_000, audioCodec: 'opus', active: false },
  { originalAudioId: '249-drc', bandwidth: 62_000, audioCodec: 'opus', active: false },
  { originalAudioId: '140', bandwidth: 129_000, audioCodec: 'mp4a.40.2', active: false },
  { originalAudioId: '139', bandwidth: 48_000, audioCodec: 'mp4a.40.5', active: false },
];

describe('YouTube audio quality', () => {
  it('chooses a compatible low-bandwidth rendition without preferring a DRC track', () => {
    expect(selectYouTubeVariant(variants, ['opus', 'mp4a'], 'low')?.originalAudioId).toBe('249');
    expect(selectYouTubeVariant(variants, ['mp4a'], 'low')?.originalAudioId).toBe('139');
  });

  it('falls back to the lowest available bitrate when no rendition is below the target', () => {
    expect(selectYouTubeVariant(variants.slice(0, 2), ['opus', 'mp4a'], 'low')?.originalAudioId).toBe('250');
  });

  it('keeps the existing preferred codec and best bitrate on the YouTube fallback', () => {
    expect(selectYouTubeVariant(variants, ['opus', 'mp4a'], 'lossless')?.originalAudioId).toBe('251');
    expect(selectYouTubeVariant(variants, ['mp4a'], 'medium')?.originalAudioId).toBe('140');
  });
});
