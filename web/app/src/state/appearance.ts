import { create } from 'zustand';

type Theme = 'system' | 'light' | 'dark';

interface Appearance {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const root = document.documentElement;
const system = matchMedia('(prefers-color-scheme: dark)');

function applyTheme(theme: Theme) {
  root.dataset.themePreference = theme;
  root.dataset.theme = theme === 'system' ? (system.matches ? 'dark' : 'light') : theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--pageBG').trim());
}

export const useAppearance = create<Appearance>()((set) => ({
  // Set by the head script before the app loads.
  theme: root.dataset.themePreference === 'dark' || root.dataset.themePreference === 'light'
    ? root.dataset.themePreference
    : 'system',
  setTheme(theme) {
    applyTheme(theme);
    set({ theme });
    try {
      localStorage.setItem('bitchord:theme', theme);
    } catch {
      // Keep the choice for this visit if the browser blocks storage.
    }
  },
}));

system.addEventListener('change', () => {
  if (useAppearance.getState().theme === 'system') applyTheme('system');
});
