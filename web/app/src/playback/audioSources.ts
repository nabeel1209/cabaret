import type { Track } from '@/data/music/types';
import { fetchTrackLinks } from '@/data/music/api';
import { queries, ranked, type MatchCandidate, type MatchTarget } from '@/data/match/trackMatcher';
import { queryClient } from '@/lib/queryClient';
import { addonBaseUrl, enabledAddons, mediaUrl, type AudioAddon, type AudioSourcePreferences } from './sourceSettings';
import { trackLog } from './trackLog';

export interface SourceStream {
  url: string;
  source: string;
  durationSec: number;
  mimeType?: string;
}

type SourceTarget = MatchTarget & { durationSec: number };
type AddonQuality = 'high' | 'lossless';

interface AddonManifest {
  id?: string;
  name?: string;
  resources?: string[];
  settings?: { key: string; default?: unknown; options?: { value: unknown }[] }[];
}

interface AddonTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  streamURL?: string;
  format?: string;
}

interface AddonStream {
  url?: string;
  manifest?: string;
  mediaType?: string;
  mimeType?: string;
  format?: string;
  encrypted?: unknown;
}

const TIMEOUT_MS = 8000;

function endpoint(base: string, route: string, params?: URLSearchParams): URL {
  const url = new URL(base);
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/${route}`;
  params?.forEach((value, key) => url.searchParams.set(key, value));
  return url;
}

async function readJson<T>(url: URL, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`Addon returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

async function manifestFor(base: string, signal: AbortSignal): Promise<AddonManifest> {
  const manifest = await readJson<AddonManifest>(endpoint(base, 'manifest.json'), signal);
  if (typeof manifest?.id !== 'string' || !manifest.id.trim()) throw new Error('This URL did not return a BitChord addon manifest.');
  if (manifest.resources?.length && !manifest.resources.some((item) => String(item).toLowerCase() === 'search')) {
    throw new Error('This addon does not offer track search.');
  }
  return manifest;
}

export async function checkAddon(rawUrl: string, signal = AbortSignal.timeout(TIMEOUT_MS)): Promise<AudioAddon> {
  const url = addonBaseUrl(rawUrl);
  if (!url) throw new Error('Enter the HTTPS address of a BitChord addon.');
  const manifest = await manifestFor(url, signal);
  const name = typeof manifest.name === 'string' ? manifest.name.trim() : '';
  return { url, name: name || manifest.id!.trim(), enabled: true };
}

function addonParams(manifest: AddonManifest, quality: AddonQuality): URLSearchParams {
  const params = new URLSearchParams();
  for (const setting of manifest.settings ?? []) {
    if (setting.key && ['string', 'number', 'boolean'].includes(typeof setting.default)) {
      params.set(setting.key, String(setting.default));
    }
  }
  const qualityOptions = manifest.settings?.find((setting) => setting.key === 'quality')?.options ?? [];
  const options = qualityOptions.map(({ value }) => String(value));
  const qualityHint = quality === 'lossless' ? /lossless|hi.?res|flac/i : /\bhigh\b|\bhq\b|320/i;
  const preferred = options.find((value) => value.toLowerCase() === quality) ?? options.find((value) => qualityHint.test(value));
  params.set('quality', preferred ?? quality.toUpperCase());
  return params;
}

function mimeOf(url: URL, answer: AddonStream): string | undefined {
  const transport = `${answer.manifest ?? ''} ${answer.mediaType ?? ''} ${answer.format ?? ''} ${url.pathname}`.toLowerCase();
  if (/\b(?:hls|m3u8|mpegurl)\b/.test(transport)) return 'application/x-mpegurl';
  if (/\b(?:dash|mpd)\b/.test(transport)) return 'application/dash+xml';
  if (/^audio\//i.test(answer.mimeType ?? '')) return answer.mimeType;
  if (/\bflac\b/.test(transport)) return 'audio/flac';
  if (/\.(?:mp4|m4a)$/i.test(url.pathname)) return 'audio/mp4';
  return undefined;
}

function addonStream(base: string, source: string, durationSec: number, answer: AddonStream): SourceStream | null {
  if (answer.encrypted != null && !/^(?:false|none|0)?$/i.test(String(answer.encrypted).trim())) return null;
  const url = typeof answer.url === 'string' ? mediaUrl(answer.url, `${base.replace(/\?.*$/, '').replace(/\/$/, '')}/`) : null;
  return url ? { source, url: url.href, durationSec, mimeType: mimeOf(url, answer) } : null;
}

function matches<T extends MatchCandidate>(candidates: T[], target: SourceTarget): T[] {
  // These are substitutes for the same recording, so do not change its playhead by several seconds.
  return ranked(candidates, target).filter(({ durationSec, artist }) =>
    !!artist && durationSec !== null && Math.abs(durationSec - target.durationSec) <= 3);
}

async function* fromAddon(addon: AudioAddon, target: SourceTarget, quality: AddonQuality, signal: AbortSignal): AsyncGenerator<SourceStream> {
  const params = addonParams(await manifestFor(addon.url, signal), quality);
  for (const query of queries(target).slice(0, 2)) {
    params.set('q', query);
    const result = await readJson<{ tracks?: AddonTrack[] }>(endpoint(addon.url, 'search', params), signal);
    const found = (result.tracks ?? []).filter((row) => typeof row?.id === 'string' && row.id &&
      typeof row.title === 'string' && typeof row.artist === 'string').map((row) => ({
      ...row,
      album: typeof row.album === 'string' ? row.album : null,
      durationSec: typeof row.duration === 'number' && Number.isFinite(row.duration) ? row.duration : null,
    }));
    const candidates = matches(found, target).slice(0, 2);
    if (!candidates.length) continue;
    params.delete('q');
    for (const row of candidates) {
      if (row.id === '.' || row.id === '..') continue;
      const answer = await readJson<AddonStream>(endpoint(addon.url, `stream/${encodeURIComponent(row.id)}`, params), signal)
        .catch(() => null);
      if (signal.aborted) return;
      const stream = answer?.url
        ? addonStream(addon.url, addon.name, target.durationSec, answer)
        : addonStream(addon.url, addon.name, target.durationSec, { url: row.streamURL, format: row.format });
      if (stream) yield stream;
    }
    return;
  }
}

async function sourceTarget(track: Track, signal: AbortSignal): Promise<SourceTarget | null> {
  if (track.isVideo || signal.aborted) return null;
  let match = track;
  if (!match.durationSec || !match.artists.length) {
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
    let cancel: () => void;
    const timeout = new Promise<null>((resolve) => {
      cancel = () => resolve(null);
      deadline.addEventListener('abort', cancel, { once: true });
    });
    try {
      const details = await Promise.race([timeout, queryClient.fetchQuery({
        queryKey: ['music', 'track-links', track.videoId],
        queryFn: () => fetchTrackLinks(track.videoId),
        staleTime: Infinity,
      })]);
      if (!details || details.videoId !== track.videoId || details.isVideo) return null;
      match = details;
    } catch {
      return null;
    } finally {
      deadline.removeEventListener('abort', cancel!);
    }
  }
  const artist = match.artists.map((item) => item.name).join(', ');
  return match.title && artist && match.durationSec
    ? { title: match.title, artist, album: match.album?.name, durationSec: match.durationSec, isExplicit: match.explicit }
    : null;
}

export async function* alternativeStreams(
  track: Track,
  settings: AudioSourcePreferences,
  signal: AbortSignal,
): AsyncGenerator<SourceStream> {
  const { quality } = settings;
  if (quality !== 'high' && quality !== 'lossless') return;
  const addons = enabledAddons(settings);
  if (!addons.length) return;
  const target = await sourceTarget(track, signal);
  if (!target) return;

  for (const addon of addons) {
    if (signal.aborted) return;
    try {
      yield* fromAddon(addon, target, quality, AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]));
    } catch {
      if (!signal.aborted) trackLog.w(`${addon.name} did not return a playable match`, track.videoId);
    }
  }
}

/** Read the STREAMINFO block of a raw FLAC stream before calling it lossless. */
export async function flacStreamInfo(url: string, signal: AbortSignal) {
  try {
    const response = await fetch(url, {
      headers: { Range: 'bytes=0-41' },
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([signal, AbortSignal.timeout(3000)]),
    });
    if (!response.ok) return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    try {
      const bytes = new Uint8Array(42);
      let length = 0;
      while (length < bytes.length) {
        const { done, value } = await reader.read();
        if (done) return null;
        const part = value.subarray(0, bytes.length - length);
        bytes.set(part, length);
        length += part.length;
      }
      if (new DataView(bytes.buffer).getUint32(0) !== 0x664c6143 || (bytes[4]! & 0x7f) !== 0 || bytes[7] !== 34) return null;
      const format = new DataView(bytes.buffer).getUint32(18);
      const sampleRateHz = format >>> 12;
      const channels = ((format >>> 9) & 7) + 1;
      const bitDepth = ((format >>> 4) & 31) + 1;
      return sampleRateHz ? { codec: 'FLAC', sampleRateHz, channels, bitDepth, lossless: true } : null;
    } finally {
      void reader.cancel().catch(() => {});
    }
  } catch {
    return null;
  }
}
