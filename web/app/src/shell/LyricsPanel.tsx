// Registers <am-lyrics>.
import '@uimaxbai/am-lyrics/am-lyrics.js';
import { Check, ChevronDown, Loader2, LocateFixed, Minus, Settings2 } from 'lucide-react';
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useCanvas } from '@/data/spotify/canvas';
import { getBridge } from '@/extension/bridge';
import { Menu, MenuHeader, MenuItem, MenuSeparator, useMenuTrigger } from '@/components/Menu';
import { LyricClock } from '@/lyrics/clock';
import { onUngrantedChange, ungrantedOrigins } from '@/lyrics/http';
import type { SourceState } from '@/lyrics/repository';
import { enabledSources } from '@/lyrics/settings';
import { sourceById, type LyricsSourceId } from '@/lyrics/sources';
import { useLyrics, useLyricsUi } from '@/lyrics/useLyrics';
import { getAudio, getPlayhead, usePlayer } from '@/state/player';
import { LyricsSettings } from './LyricsSettings';

type AmLyricsElement = HTMLElement & {
  currentTime: number;
  ttml?: string;
  interpolate: boolean;
  autoScroll: boolean;
  noBlur: boolean;
  fontFamily?: string;
  updateComplete?: Promise<unknown>;
  // am-lyrics also clears its manual-scroll timeout when it scrolls to this line.
  scrollToActiveLineYouLy: (line: HTMLElement, forceScroll: boolean) => void;
  handleUserScroll: () => void;
};

const LYRIC_SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/**
 * am-lyrics' own footer offers to fetch from its own providers; ours decide
 * (prompt §10.2). It stays in the layout, only unseen: am-lyrics measures its
 * scroll range to the footer, and `display: none` collapsed that range to zero,
 * so the lyrics never scrolled.
 */
const HIDE_FOOTER = '.lyrics-footer { visibility: hidden !important; pointer-events: none !important; }';

/** The phone's lyric typeface (@font-face in styles/global.css), then the app's. */
const LYRIC_FONT = "'BitChord SF Pro Display', 'DM Sans', system-ui, sans-serif";

let lyricFont: Promise<void> | null = null;
let lyricFontLoaded = false;

/**
 * Both weights, fetched once. am-lyrics measures its lines for the scroll and
 * the wipe, so it's only built once the face is in: built earlier, it laid
 * out in the fallback and then jumped when the font arrived. A slow network
 * gives up after 1.5 s and lets the fallback show.
 */
function loadLyricFont(): Promise<void> {
  lyricFont ??= Promise.race([
    Promise.all([document.fonts.load(`700 28px ${LYRIC_FONT}`), document.fonts.load(`400 28px ${LYRIC_FONT}`)]),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ])
    .catch(() => undefined)
    .then(() => {
      lyricFontLoaded = true;
    });
  return lyricFont;
}

function useLyricFont(): boolean {
  const [ready, setReady] = useState(lyricFontLoaded);
  useEffect(() => {
    if (!ready) void loadLyricFont().then(() => setReady(true));
  }, [ready]);
  return ready;
}

function lyricAtPlayback(container: HTMLElement, time: number): HTMLElement | undefined {
  const active = container.querySelector<HTMLElement>('.lyrics-line[aria-current="true"], .lyrics-gap.active');
  if (active) return active;
  const lines = container.querySelectorAll<HTMLElement>('.lyrics-line:not(.lyrics-gap)');
  let target = lines[0];
  // Between phrases, use the previous line, or the first before singing begins.
  for (const line of lines) {
    if (Number(line.dataset.startTime) > time) break;
    target = line;
  }
  return target;
}

function isAwayFromLyric(container: HTMLElement, target: HTMLElement): boolean {
  const padding = getComputedStyle(container).getPropertyValue('--lyrics-scroll-padding-top').trim() || '12%';
  const value = Number.parseFloat(padding) || 0;
  const inset = padding.endsWith('%') ? container.clientHeight * value / 100 : value;
  const top = Math.min(Math.max(0, target.offsetTop - inset), Math.max(0, container.scrollHeight - container.clientHeight));
  return Math.abs(container.scrollTop - top) > 24;
}

// Keep the playback highlight legible across accents and lyric backdrops.
const LYRIC_CONTRAST = `
  :host {
    --am-lyrics-highlight-color: var(--lyrics-highlight);
    --lyplus-text-secondary: var(--lyrics-muted);
    --am-lyrics-highlight-surface: var(--lyrics-hover);
  }
  .lyrics-container .lyrics-line:not(.lyrics-gap) { opacity: 1 !important; }
  .lyrics-container:focus-visible {
    outline: 2px solid var(--lyrics-text);
    outline-offset: -2px;
  }
  /* Switch text and surface colors together when the theme or Canvas changes. */
  .lyrics-container .lyrics-line:not(.lyrics-gap) .lyrics-syllable,
  .lyrics-container .lyrics-line:not(.lyrics-gap) .lyrics-syllable span.char {
    transition-property: transform !important;
  }
  .lyrics-line:not(.lyrics-gap) .lyrics-syllable.line-synced { opacity: 1 !important; }
  .lyrics-translation-container,
  .lyrics-romanization-container { opacity: 1; transition: none; }
  .lyrics-container:not(.is-unsynced) .lyrics-line:not(.lyrics-gap) .main-vocal-container {
    --lyplus-text-secondary: var(--lyrics-inactive);
  }
  .lyrics-container:not(.is-unsynced) .lyrics-line.active .main-vocal-container {
    --lyplus-text-secondary: var(--lyrics-current-line);
  }
  .lyrics-line.active .main-vocal-container .lyrics-syllable.finished.no-chars:not(.line-synced),
  .lyrics-line.active .main-vocal-container .lyrics-syllable.finished:not(.line-synced) span.char {
    background-image: none !important;
    background-color: var(--lyrics-current-line) !important;
  }
  .lyrics-container:not(.is-unsynced) .lyrics-line:not(.active, .lyrics-gap) .main-vocal-container {
    --lyplus-text-primary: var(--lyrics-inactive);
  }
  .lyrics-container:not(.is-unsynced) .lyrics-line:not(.active) .main-vocal-container .lyrics-syllable.line-synced {
    color: var(--lyplus-text-secondary) !important;
  }
  .lyrics-container:not(.is-unsynced) .lyrics-line:not(.active) .main-vocal-container .lyrics-syllable.line-synced span.char {
    background-color: var(--lyplus-text-secondary) !important;
  }
`;

/**
 * The full-screen player's sizing (report §7): its line size, set on the host
 * by breakpoint, replaces all three of am-lyrics' container tiers, and the
 * current line sits a third of the way down. Scoped to `data-full`, so the
 * side panel keeps the library's own sizes.
 */
const FULL_SIZE =
  ':host([data-full]) .lyrics-container { --lyplus-font-size-base: var(--bitchord-lyric-size, 34px);' +
  ' --am-lyrics-line-height: 1.2; --am-lyrics-line-spacing: calc(var(--bitchord-lyric-size, 34px) * 0.7);' +
  ' --lyrics-scroll-padding-top: 30%; --am-lyrics-inline-padding: 0px; }';

/**
 * am-lyrics, exactly as it is, fed our TTML and a steered clock (prompt §10.2).
 * The clock reads the media time each frame, stamps the reading with when it
 * was taken, and is told about every seek and track change: the "lyric clock
 * dates readings by sample time" lesson. No React state per frame: the time is
 * written straight onto the element.
 */
function LyricsView({ ttml, full, synced }: { ttml: string; full: boolean; synced: boolean }) {
  const id = useId();
  const host = useRef<HTMLDivElement>(null);
  const element = useRef<AmLyricsElement | null>(null);
  const syncButton = useRef<HTMLButtonElement>(null);
  const [canSync, setCanSync] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const deck = usePlayer((s) => s.deck);
  const mixing = usePlayer((s) => s.mixing);
  const videoId = usePlayer((s) => s.nowPlaying?.videoId);

  // Created by hand, with its TTML set before it's attached: am-lyrics starts
  // loading the moment it connects, and through React the properties arrive
  // a beat later, so its first load went to its own providers with no title
  // and finished after ours, wiping it.
  useEffect(() => {
    const el = document.createElement('am-lyrics') as AmLyricsElement;
    el.ttml = ttml;
    el.interpolate = true;
    el.autoScroll = true;
    el.noBlur = true;
    el.fontFamily = LYRIC_FONT;
    el.className = 'block min-h-0 flex-1 overflow-hidden';
    el.toggleAttribute('data-full', full);
    const onLineClick = (event: Event) => {
      const timestamp = (event as CustomEvent<{ timestamp: number }>).detail?.timestamp;
      if (typeof timestamp === 'number') usePlayer.getState().seek(timestamp / 1000);
    };
    el.addEventListener('line-click', onLineClick);
    host.current?.append(el);
    element.current = el;
    let container: HTMLElement | null = null;
    let scrollModeObserver: MutationObserver | undefined;
    let currentLyricObserver: MutationObserver | undefined;
    const checkScrollPosition = () => {
      if (!container || !synced) return;
      const target = container.classList.contains('user-scrolling') ? lyricAtPlayback(container, el.currentTime) : undefined;
      const away = !!target && isAwayFromLyric(container, target);
      if (!away && document.activeElement === syncButton.current) container.focus({ preventScroll: true });
      setCanSync(away);
    };
    const onScrollKey = (event: KeyboardEvent) => {
      if (event.target !== container || event.altKey || event.ctrlKey || event.metaKey || !LYRIC_SCROLL_KEYS.has(event.key)) return;
      // Keep native scrolling on Space while bypassing the player's Space shortcut.
      if (event.key === ' ') event.stopPropagation();
      el.handleUserScroll();
    };
    void Promise.resolve(el.updateComplete).then(() => {
      const root = el.shadowRoot;
      if (!el.isConnected || !root) return;
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(HIDE_FOOTER + LYRIC_CONTRAST + FULL_SIZE);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
      container = root.querySelector<HTMLElement>('.lyrics-container');
      if (container) {
        container.tabIndex = 0;
        container.addEventListener('keydown', onScrollKey);
        if (synced) {
          container.addEventListener('scroll', checkScrollPosition, { passive: true });
          scrollModeObserver = new MutationObserver(checkScrollPosition);
          scrollModeObserver.observe(container, { attributes: true, attributeFilter: ['class'] });
          currentLyricObserver = new MutationObserver(checkScrollPosition);
          currentLyricObserver.observe(container, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
          checkScrollPosition();
        }
      }
    });
    return () => {
      container?.removeEventListener('keydown', onScrollKey);
      container?.removeEventListener('scroll', checkScrollPosition);
      scrollModeObserver?.disconnect();
      currentLyricObserver?.disconnect();
      el.removeEventListener('line-click', onLineClick);
      el.remove();
      element.current = null;
    };
    // Mounted once per track and provider; updates to the TTML are handed over below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (element.current && element.current.ttml !== ttml) element.current.ttml = ttml;
  }, [ttml]);

  useEffect(() => {
    const audio = getAudio();
    const el = element.current;
    if (!audio || !el) return;
    if (mixing) {
      // A loop mix plays the song from a deck while its element sits paused:
      // follow the mix's playhead, which loops and moves at the ramped tempo.
      // A loop's wrap (or the handover) is a jump on purpose, not drift to steer out.
      const start = getPlayhead()?.sec ?? audio.currentTime;
      const clock = new LyricClock(start * 1000);
      let discontinuity = 0;
      let last = start;
      let frame = 0;
      const tick = () => {
        const now = performance.now();
        const sec = getPlayhead()?.sec ?? last;
        if (sec < last - 0.15 || sec > last + 1) discontinuity++;
        last = sec;
        el.currentTime = clock.frame(now, Math.trunc(sec * 1000), now, discontinuity);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frame);
    }
    const clock = new LyricClock(audio.currentTime * 1000);
    let discontinuity = 0;
    let frame = 0;
    const tick = () => {
      const now = performance.now();
      // The reading and its stamp are taken together.
      el.currentTime = clock.frame(now, Math.trunc(audio.currentTime * 1000), now, discontinuity);
      frame = requestAnimationFrame(tick);
    };
    const hold = () => {
      cancelAnimationFrame(frame);
      const ms = audio.currentTime * 1000;
      clock.hold(ms, performance.now());
      el.currentTime = ms;
    };
    const resume = () => {
      cancelAnimationFrame(frame);
      clock.restart();
      frame = requestAnimationFrame(tick);
    };
    const onSeeking = () => {
      discontinuity++;
      if (audio.paused) hold();
    };
    audio.addEventListener('seeking', onSeeking);
    audio.addEventListener('seeked', onSeeking);
    audio.addEventListener('pause', hold);
    audio.addEventListener('play', resume);
    if (audio.paused) hold();
    else resume();
    return () => {
      cancelAnimationFrame(frame);
      audio.removeEventListener('seeking', onSeeking);
      audio.removeEventListener('seeked', onSeeking);
      audio.removeEventListener('pause', hold);
      audio.removeEventListener('play', resume);
    };
  }, [deck, videoId, ttml, mixing]);

  function syncLyrics() {
    const el = element.current;
    const container = el?.shadowRoot?.querySelector<HTMLElement>('.lyrics-container');
    if (!el || !container) return;
    const target = lyricAtPlayback(container, el.currentTime);
    if (!target) return;
    el.scrollToActiveLineYouLy(target, true);
    if (document.activeElement === syncButton.current) container.focus({ preventScroll: true });
    setCanSync(false);
    setSyncCount((count) => count + 1);
  }

  return (
    <div className="relative flex min-h-0 flex-1">
      {synced && canSync && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-1 flex justify-center">
          <button
            ref={syncButton}
            type="button"
            className="lyrics-toolbar-button lyrics-return-button pointer-events-auto gap-1.5 px-4 type-body-emphasized"
            aria-controls={id}
            onClick={syncLyrics}
          >
            <LocateFixed size={16} aria-hidden="true" />
            Back to current lyric
          </button>
        </div>
      )}
      <div id={id} ref={host} className="flex min-h-0 flex-1" />
      <span role="status" className="sr-only">
        {syncCount > 0 && <span key={syncCount}>Lyrics synced to playback.</span>}
      </span>
    </div>
  );
}

function useUngranted(): string[] {
  return useSyncExternalStore(onUngrantedChange, () => [...ungrantedOrigins].join(','), () => '')
    .split(',')
    .filter(Boolean);
}

const NO_STATES: Partial<Record<LyricsSourceId, SourceState>> = {};

/** The provider picker: which provider these lyrics are from, and the others' answers for this track. */
function ProviderPicker({ current, full, closeButton }: {
  current: LyricsSourceId | null;
  full: boolean;
  closeButton?: ReactNode;
}) {
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? '');
  const states = useLyricsUi((s) => s.states[videoId]) ?? NO_STATES;
  const picked = useLyricsUi((s) => s.picked[videoId]);
  const pick = useLyricsUi((s) => s.pick);
  const { origin, close, trigger } = useMenuTrigger();
  const [settings, setSettings] = useState(false);
  const label = current ? sourceById(current)?.label : 'Lyrics';

  return (
    <div
      className={
        full
          ? 'flex items-center justify-between gap-2 px-0 pt-2 pb-1'
          : 'flex items-center justify-between gap-2 px-(--panel-padding) pt-2 pb-1'
      }
    >
      <button
        type="button"
        className="lyrics-toolbar-button gap-1 px-2 type-body-emphasized"
        aria-label={current ? `Lyrics source, ${label}` : 'Lyrics source'}
        {...trigger}
      >
        <span className="lyrics-source-name truncate">{label}</span>
        <span className="lyrics-source-short">Source</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div className="flex shrink-0 items-center gap-2">
        <button
          type="button"
          className="lyrics-toolbar-button"
          aria-label="Lyric settings"
          onClick={() => setSettings(true)}
        >
          <Settings2 size={16} aria-hidden="true" />
        </button>
        {closeButton}
      </div>
      {origin && (
        <Menu {...origin} placement="below-end" onClose={close} label="Lyrics provider">
          <MenuItem checked={!picked} onSelect={() => (close(), pick(videoId, null))}>
            Best available
          </MenuItem>
          <MenuSeparator />
          <MenuHeader>{current ? `Lyrics from ${label}` : 'Providers'}</MenuHeader>
          {enabledSources().map((id) => {
            const state = states[id];
            return (
              <MenuItem
                key={id}
                checked={picked === id}
                trailing={
                  state === 'pending' ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : state === 'found' ? (
                    <Check size={13} />
                  ) : state === 'missing' ? (
                    <Minus size={13} />
                  ) : undefined
                }
                onSelect={() => (close(), pick(videoId, id))}
              >
                {sourceById(id)?.label}
              </MenuItem>
            );
          })}
          <MenuSeparator />
          <MenuItem onSelect={() => (close(), setSettings(true))}>Lyric Settings…</MenuItem>
        </Menu>
      )}
      {settings && <LyricsSettings onClose={() => setSettings(false)} />}
    </div>
  );
}

function PermissionNotice({ origins }: { origins: string[] }) {
  const names = origins.map((o) => new URL(o).host.replace(/^www\./, ''));
  return (
    <div className="mx-4 my-1.5 flex items-center gap-2.5 rounded-[10px] bg-(--lyrics-hover) px-2.5 py-2 type-callout">
      <span>
        {names.slice(0, 2).join(', ')}
        {names.length > 2 ? ` and ${names.length - 2} more` : ''} need the extension’s permission.
      </span>
      <button
        className="flex-none type-callout-emphasized text-(--lyrics-text) underline"
        // The notice stays until the extension confirms the grant (checked when this tab comes back).
        onClick={() => void getBridge()?.call('lyrics.requestPermissions', { origins })}
      >
        Allow
      </button>
    </div>
  );
}

/**
 * The track's Spotify Canvas behind the lyrics, dimmed so they stay legible.
 * Muted and looping, it fades in once it can play and pauses with the music.
 *
 * The blur runs on a quarter-size video that is then scaled up 4×: a 3px blur
 * there reads as about 12px on screen for a sixteenth of the pixels, which is
 * what keeps a blurred, playing video cheap. The 5% overscan on each side
 * keeps the soft edges out of view.
 */
function CanvasBackdrop({ url }: { url: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const playing = usePlayer((s) => s.status === 'playing' || s.status === 'buffering');
  useEffect(() => setReady(false), [url]);
  useEffect(() => {
    const el = video.current;
    if (!el || !ready) return;
    if (playing) void el.play().catch(() => undefined);
    else el.pause();
  }, [playing, ready]);
  return (
    <video
      ref={video}
      key={url}
      className="absolute top-[-5%] left-[-5%] -z-1 size-[27.5%] origin-[0_0] scale-400 object-cover opacity-0 blur-[3px] transition-opacity duration-600 data-ready:opacity-[0.17]"
      data-ready={ready || undefined}
      src={url}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      onCanPlay={() => setReady(true)}
      onError={() => setReady(false)}
    />
  );
}

const panel = 'relative isolate flex min-h-0 flex-1 flex-col overflow-hidden text-(--lyrics-muted) [container:lyrics/inline-size] [--lyrics-hover:color-mix(in_srgb,var(--lyrics-text)_var(--lyrics-hover-strength,8%),transparent)]';
// The full-screen player's column (report §7): lines 26px, then 30px from 980px, 36px from 1320px and 42px from 1680px.
const fullSizes =
  '[--bitchord-lyric-size:26px] min-[980px]:[--bitchord-lyric-size:30px] min-[1320px]:[--bitchord-lyric-size:48px] min-[1680px]:[--bitchord-lyric-size:52px]';

/**
 * The lyrics, with their provider picker and empty states: the side panel
 * (report §7), and the right-hand column of the full-screen player, where the
 * lines are larger and use the same contrast as the side panel.
 */
export function LyricsPanel({ variant = 'panel', closeButton }: { variant?: 'panel' | 'full'; closeButton?: ReactNode }) {
  const lyrics = useLyrics();
  const hasTrack = usePlayer((s) => s.nowPlaying !== null);
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? '');
  // A provider picked by hand that came back with nothing is named in the
  // empty state: the lyrics didn't go missing, this one provider hasn't got them.
  const picked = useLyricsUi((s) => s.picked[videoId]);
  const ungranted = useUngranted();
  const canvas = useCanvas();
  const fontReady = useLyricFont();
  const result = lyrics.data;
  const full = variant === 'full';
  const showCanvas = !full && !!canvas;
  const surface = full ? `animate-fade-in px-2.5 ${fullSizes}` : showCanvas ? 'bg-[#161618]' : '';
  const empty = full
    ? 'flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center type-title-3'
    : 'flex flex-1 flex-col items-center justify-center gap-2 px-6 pb-20 text-center type-[400_12px/16px]';
  const emptyTitle = full ? 'type-title-1-emphasized text-(--lyrics-text)' : 'type-[600_12px/16px] text-(--lyrics-text)';

  return (
    <div className={`${panel} ${surface}`} data-lyrics-backdrop={showCanvas || undefined}>
      {showCanvas && <CanvasBackdrop url={canvas} />}
      <ProviderPicker current={result?.source ?? null} full={full} closeButton={closeButton} />
      {/* Only worth raising when nothing was found: then the hosts behind the extension might have it. */}
      {ungranted.length > 0 && !result && !lyrics.isFetching && <PermissionNotice origins={ungranted} />}
      {!hasTrack ? (
        <div className={empty}>
          <p className={emptyTitle}>No lyrics available</p>
          <p>Play a song to see its lyrics here.</p>
        </div>
      ) : (lyrics.isPending && lyrics.fetchStatus !== 'idle') || (result && !fontReady) ? (
        <div className={empty}>
          <Loader2 size={20} className="animate-spin" />
        </div>
      ) : result ? (
        <LyricsView key={`${videoId}:${result.source}:${result.synced}`} ttml={result.ttml} full={full} synced={result.synced} />
      ) : picked ? (
        <div className={empty}>
          <p className={emptyTitle}>Not on {sourceById(picked)?.label ?? 'this provider'}</p>
          <p>This provider hasn’t got this song. Pick another, or Best available, in the list above.</p>
        </div>
      ) : (
        <div className={empty}>
          <p className={emptyTitle}>No lyrics available</p>
          <p>None of the lyric providers has this song. Try another in the list above.</p>
        </div>
      )}
    </div>
  );
}
