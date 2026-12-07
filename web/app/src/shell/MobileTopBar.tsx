import { Menu } from 'lucide-react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { LogoMark } from '@/components/icons/LogoMark';
import { UpNextIcon } from '@/components/icons/Transport';
import { useUi } from '@/state/ui';

/** Below 484px the sidebar folds into this bar and a drawer (report §11). */
export function MobileTopBar({ hideQueue = false }: { hideQueue?: boolean }) {
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const drawerOpen = useUi((s) => s.drawerOpen);
  const queueOpen = useUi((s) => s.sidePanel === 'up-next');
  const toggleSidePanel = useUi((s) => s.toggleSidePanel);
  return (
    <header className="hidden max-sm:absolute max-sm:inset-x-(--body-gutter) max-sm:top-2.5 max-sm:z-[calc(var(--z-web-chrome)-2)] max-sm:grid max-sm:h-[52px] max-sm:rounded-(--radius-panel) max-sm:grid-cols-[44px_1fr_44px] max-sm:items-center max-sm:px-1 max-sm:glass-material">
      <button className="grid size-11 place-items-center rounded-full bg-quinary text-key" aria-label="Open menu" aria-controls="main-sidebar" aria-expanded={drawerOpen} onClick={() => setDrawerOpen(true)}>
        <Menu size={20} strokeWidth={2} />
      </button>
      <PrefetchLink to="/home" className="inline-flex items-center gap-1.5 justify-self-center type-[700_16px/20px]" aria-label="Cabaret, Home">
        <LogoMark size={20} className="text-primary" />
        <span>Cabaret</span>
      </PrefetchLink>
      {!hideQueue && <button className="grid size-11 place-items-center rounded-full bg-quinary text-key aria-pressed:text-key" aria-label="Up Next" aria-pressed={queueOpen} onClick={() => toggleSidePanel('up-next')}>
        <UpNextIcon size={20} />
      </button>}
    </header>
  );
}
