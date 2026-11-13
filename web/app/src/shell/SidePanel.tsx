import { X } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { useUi } from '@/state/ui';
import { UpNext } from './UpNext';

// am-lyrics is large; it loads the first time the panel opens (prompt §3).
const LyricsPanel = lazy(() => import('./LyricsPanel').then((m) => ({ default: m.LyricsPanel })));

/** Up Next / Lyrics glass panel (report §7). */
export function SidePanel() {
  const panel = useUi((s) => s.sidePanel);
  const close = useUi((s) => s.closeSidePanel);
  // Hidden under the full-screen player, which has its own lyrics: one am-lyrics at a time.
  const fullScreen = useUi((s) => s.fullScreen);
  if (!panel || fullScreen) return null;

  return (
    <aside
      className="absolute inset-y-5 right-5 z-(--z-web-chrome) flex w-[min(374px,calc(100%-40px))] animate-slide-in flex-col overflow-hidden rounded-[26px] glass-material max-sm:inset-x-4 max-sm:bottom-4 max-sm:top-[86px] max-sm:w-auto min-[1180px]:right-[52px]"
      aria-label={panel === 'up-next' ? 'Up Next' : 'Lyrics'}
    >
      <button type="button" aria-label="Close panel" onClick={close}
        className="absolute right-3 bottom-3 z-2 grid size-8 place-items-center rounded-full bg-thick-material text-secondary hover:text-primary">
        <X size={17} />
      </button>
      {panel === 'up-next' ? (
        <UpNext />
      ) : (
        <Suspense fallback={null}>
          <LyricsPanel />
        </Suspense>
      )}
    </aside>
  );
}
