import { create } from 'zustand';

export const AUDIO_QUALITIES = [
  { value: 'low', label: 'Low', detail: 'YouTube Music at around 64 kbps when available.' },
  { value: 'medium', label: 'Medium', detail: 'Best available audio from YouTube Music.' },
  { value: 'high', label: 'High', detail: 'Request high quality from your addons, with YouTube Music as a fallback.' },
  { value: 'lossless', label: 'Lossless', detail: 'Request lossless from your addons, with YouTube Music as a fallback.' },
] as const;

export type AudioQuality = (typeof AUDIO_QUALITIES)[number]['value'];

export interface AudioAddon {
  url: string;
  name: string;
  enabled: boolean;
}

export interface AudioSourcePreferences {
  quality: AudioQuality;
  addons: AudioAddon[];
}

interface AudioSourceSettings extends AudioSourcePreferences {
  update: (settings: Partial<AudioSourcePreferences>) => void;
}

const KEY = 'bitchord:audio-sources';
const defaults: AudioSourcePreferences = { quality: 'medium', addons: [] };

export function mediaUrl(raw: string, base?: string): URL | null {
  if (!raw.trim()) return null;
  try {
    const url = new URL(raw.trim(), base);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    return url;
  } catch {
    return null;
  }
}

export function addonBaseUrl(raw: string): string | null {
  const url = mediaUrl(raw);
  if (!url) return null;
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/manifest\.json$/i, '') || '/';
  return url.pathname === '/' && !url.search ? url.origin : url.href;
}

function load(): AudioSourcePreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioSourcePreferences>;
    const quality = AUDIO_QUALITIES.find(({ value }) => value === saved.quality)?.value ?? defaults.quality;
    const addons = Array.isArray(saved.addons) ? saved.addons.filter((addon) => addon &&
      typeof addon.url === 'string' && addonBaseUrl(addon.url) === addon.url &&
      typeof addon.name === 'string' && typeof addon.enabled === 'boolean') : [];
    return { quality, addons };
  } catch {
    return defaults;
  }
}

export const useAudioSources = create<AudioSourceSettings>()((set, get) => ({
  ...load(),
  update(change) {
    set(change);
    const { quality, addons } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ quality, addons }));
    } catch {
      // The preference still works for this visit when storage is unavailable.
    }
  },
}));

export function enabledAddons(settings: AudioSourcePreferences): AudioAddon[] {
  return settings.quality === 'high' || settings.quality === 'lossless'
    ? settings.addons.filter((addon) => addon.enabled)
    : [];
}
