import type { AudioQuality } from '../sourceSettings';

interface AudioVariant {
  active: boolean;
  originalAudioId?: string | null;
  audioCodec?: string | null;
  audioBandwidth?: number | null;
  bandwidth: number;
}

export const bandwidthOf = (track: AudioVariant) => track.audioBandwidth ?? track.bandwidth;

export function selectYouTubeVariant<T extends AudioVariant>(
  tracks: T[],
  preferredCodecs: readonly string[],
  quality: AudioQuality,
): T | undefined {
  const standard = tracks.filter((track) => !/drc/i.test(track.originalAudioId ?? ''));
  if (quality === 'low') {
    const compatible = standard.filter((track) => preferredCodecs.some((codec) => track.audioCodec?.startsWith(codec)) && bandwidthOf(track) > 0);
    compatible.sort((a, b) => bandwidthOf(a) - bandwidthOf(b));
    const capped = compatible.filter((track) => bandwidthOf(track) <= 64_000);
    if (compatible.length) return capped.at(-1) ?? compatible[0];
  }
  for (const codec of preferredCodecs) {
    const best = standard.filter((track) => track.audioCodec?.startsWith(codec)).sort((a, b) => bandwidthOf(b) - bandwidthOf(a))[0];
    if (best) return best;
  }
  return tracks.find((track) => track.active);
}
