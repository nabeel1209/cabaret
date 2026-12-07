import { X } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { UpNext } from './UpNext';

// am-lyrics is large; it loads the first time the panel opens (prompt §3).
const LyricsPanel = lazy(() => import('./LyricsPanel').then((m) => ({ default: m.LyricsPanel })));

/** Up Next / Lyrics glass panel (report §7). */
export function SidePanel() {
  const panel = useUi((s) => s.sidePanel);
  const close = useUi((s) => s.closeSidePanel);
  const hasTrack = usePlayer((s) => !!s.nowPlaying?.videoId);
  // Hidden under the full-screen player, which has its own lyrics: one am-lyrics at a time.
  const fullScreen = useUi((s) => s.fullScreen);
  if (!panel || fullScreen) return null;

  const closeButton = (
    <button
      type="button"
      aria-label="Close panel"
      onClick={close}
      className={panel === 'lyrics'
        ? 'lyrics-toolbar-button shrink-0'
        : 'grid size-7 shrink-0 place-items-center rounded-[6px] text-secondary hover:bg-quinary hover:text-primary'}
    >
      <X size={17} />
    </button>
  );

  return (
    <aside
      className="absolute inset-y-(--shell-inset) right-(--shell-inset) z-(--z-web-chrome) flex w-(--side-panel-content-width) animate-slide-in flex-col overflow-hidden rounded-(--radius-panel) glass-material sm:max-[1180px]:bottom-(--player-clearance) max-sm:inset-x-(--body-gutter) max-sm:top-(--mobile-top-bar-height) max-sm:w-auto max-sm:data-[has-track]:bottom-(--player-clearance)"
      aria-label={panel === 'up-next' ? 'Up Next' : 'Lyrics'}
      data-has-track={hasTrack || undefined}
    >
      {panel === 'up-next' ? (
        <UpNext closeButton={closeButton} />
      ) : (
        <Suspense fallback={<div className="flex justify-end px-(--panel-padding) pt-3 pb-1">{closeButton}</div>}>
          <LyricsPanel closeButton={closeButton} />
        </Suspense>
      )}
    </aside>
  );
}
