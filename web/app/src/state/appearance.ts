import { create } from 'zustand';
import { accentTokens, DEFAULT_ACCENT, normalizeAccent } from './accent';

type Theme = 'system' | 'light' | 'dark';

interface Appearance {
  theme: Theme;
  accent: string | null;
  setTheme: (theme: Theme) => void;
  setAccent: (accent: string | null) => void;
}

const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');
const accentStorageKey = 'bitchord:accent';
const accentProperties = Object.keys(accentTokens(DEFAULT_ACCENT, false));

function readAccent() {
  try {
    return normalizeAccent(localStorage.getItem(accentStorageKey));
  } catch {
    return null;
  }
}

function applyAccent(accent: string | null) {
  root.toggleAttribute('data-custom-accent', accent !== null);
  if (accent === null) {
    for (const property of accentProperties) root.style.removeProperty(property);
  } else {
    const tokens = accentTokens(accent, root.dataset.theme === 'dark');
    for (const [property, value] of Object.entries(tokens)) root.style.setProperty(property, value);
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--pageBG').trim());
}

function applyTheme(theme: Theme) {
  root.dataset.themePreference = theme;
  root.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme;
  applyAccent(useAppearance.getState().accent);
}

export const useAppearance = create<Appearance>()((set) => ({
  // Set by the head script before the app loads.
  theme: root.dataset.themePreference === 'dark' || root.dataset.themePreference === 'light'
    ? root.dataset.themePreference
    : 'system',
  accent: readAccent(),
  setTheme(theme) {
    applyTheme(theme);
    set({ theme });
    try {
      localStorage.setItem('bitchord:theme', theme);
    } catch {
      // Keep the choice for this visit if the browser blocks storage.
    }
  },
  setAccent(value) {
    const accent = normalizeAccent(value);
    if (value !== null && accent === null) return;
    applyAccent(accent);
    set({ accent });
    try {
      if (accent === null) localStorage.removeItem(accentStorageKey);
      else localStorage.setItem(accentStorageKey, accent);
    } catch {
      // Keep the choice for this visit if the browser blocks storage.
    }
  },
}));

// This module runs before React mounts, using the theme set by the head script.
applyAccent(useAppearance.getState().accent);

system.addEventListener('change', () => {
  if (useAppearance.getState().theme === 'system') applyTheme('system');
});
