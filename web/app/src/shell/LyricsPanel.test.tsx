// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { LyricsPanel } from './LyricsPanel';

const { seek } = vi.hoisted(() => ({ seek: vi.fn() }));
vi.mock('@/state/player', () => {
  const state = { nowPlaying: { videoId: 'test-track' }, mixing: false, seek };
  return {
    usePlayer: Object.assign((select: (s: typeof state) => unknown) => select(state), { getState: () => state }),
    getAudio: () => null,
  };
});
vi.mock('@/data/spotify/canvas', () => ({ useCanvas: () => null }));
vi.mock('@/lyrics/useLyrics', async () => {
  const { writeTtml } = await import('@/lyrics/ttml');
  const { line } = await import('@/lyrics/model');
  return {
    useLyrics: () => ({ data: {
      synced: true,
      ttml: writeTtml([line(1000, 'First line'), line(5000, 'Current line'), line(10000, 'Next line')]),
    } }),
    useLyricsUi: (select: (s: { states: object; picked: object }) => unknown) => select({ states: {}, picked: {} }),
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'fonts');
});

it.each(['panel', 'full'] as const)('shows a return button only away from the current lyric in the %s view', async (variant) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  Object.defineProperty(document, 'fonts', { configurable: true, value: { load: async () => [] } });
  if (variant === 'full') {
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) => {
      const result = matchMedia(query);
      if (query === '(prefers-reduced-motion: reduce)') Object.defineProperty(result, 'matches', { value: true });
      return result;
    });
  }
  seek.mockClear();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const syncButton = () => host.querySelector<HTMLButtonElement>('button[aria-controls]');
  try {
    await act(() => root.render(<LyricsPanel variant={variant} />));
    const lyric = host.querySelector('am-lyrics') as (HTMLElement & { currentTime: number; lineMotion: string }) | null;
    const container = lyric?.shadowRoot?.querySelector<HTMLElement>('.lyrics-container');
    const active = container?.querySelector<HTMLElement>('#lyrics-line-1');
    const next = container?.querySelector<HTMLElement>('#lyrics-line-2');
    expect(active?.textContent).toContain('Current line');
    expect(syncButton()).toBeNull();
    expect(container?.tabIndex).toBe(0);

    if (variant === 'panel') lyric!.lineMotion = 'instant';
    else expect(container?.classList.contains('reduced-motion')).toBe(true);
    Object.defineProperty(active, 'offsetTop', { value: 160 });
    Object.defineProperty(next, 'offsetTop', { value: 240 });
    Object.defineProperty(container, 'scrollHeight', { value: 600 });
    await act(async () => {
      await vi.waitFor(() => {
        container!.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, composed: true }));
        expect(container!.classList.contains('user-scrolling')).toBe(true);
      });
      lyric!.currentTime = 5500;
      container!.scrollTop = 160;
      container!.dispatchEvent(new Event('scroll'));
    });
    expect(active?.getAttribute('aria-current')).toBe('true');
    expect(syncButton()).toBeNull();

    await act(() => {
      container!.scrollTop = 300;
      container!.dispatchEvent(new Event('scroll'));
    });
    const button = syncButton()!;
    expect(button.textContent).toContain('Back to current lyric');
    expect(document.getElementById(button.getAttribute('aria-controls')!)?.contains(lyric)).toBe(true);

    button.focus();
    await act(() => button.click());
    expect(container!.scrollTop).toBe(160);
    expect(container!.classList.contains('user-scrolling')).toBe(false);
    expect(syncButton()).toBeNull();
    expect(lyric!.shadowRoot?.activeElement).toBe(container);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Lyrics synced to playback.');
    expect(seek).not.toHaveBeenCalled();
    expect(lyric!.currentTime).toBe(5500);

    await act(() => { lyric!.currentTime = 10400; });
    expect(container!.scrollTop).toBe(240);
  } finally {
    await act(() => root.unmount());
    host.remove();
  }
});
