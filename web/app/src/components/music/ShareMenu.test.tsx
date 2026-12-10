// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ShareChoices } from './ShareMenu';

afterEach(() => vi.unstubAllGlobals());

it('offers two destinations, copies the chosen link and keeps failed copies available', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await act(() => root.render(<ShareChoices target={{ kind: 'playlist', id: 'VLPL123', title: 'My playlist' }} />));
    const buttons = host.querySelectorAll('button');
    expect([...buttons].map((button) => button.textContent)).toEqual(['YouTube Music', 'Cabaret']);
    await act(async () => buttons[0]!.click());
    expect(writeText).toHaveBeenLastCalledWith('https://music.youtube.com/playlist?list=PL123');
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Link copied.');
    await act(async () => buttons[1]!.click());
    expect(writeText).toHaveBeenLastCalledWith(`${window.location.origin}/playlist/VLPL123`);
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Select and copy');
    expect(host.querySelector('input')?.value).toBe(`${window.location.origin}/playlist/VLPL123`);
  } finally {
    await act(() => root.unmount());
    host.remove();
  }
});

it('uses the system share sheet and handles cancellation without reporting an error', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const share = vi.fn().mockRejectedValue(new DOMException('Cancelled', 'AbortError'));
  vi.stubGlobal('navigator', { share });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await act(() => root.render(<ShareChoices target={{ kind: 'song', id: 'abc', title: 'Song' }} />));
    await act(async () => host.querySelectorAll('button')[1]!.click());
    expect(share).toHaveBeenCalledWith({ title: 'Song', url: `${window.location.origin}/song/abc` });
    expect(host.querySelector('[role="status"]')).toBeNull();
    expect(host.querySelector('button')?.disabled).toBe(false);
  } finally {
    await act(() => root.unmount());
    host.remove();
  }
});
