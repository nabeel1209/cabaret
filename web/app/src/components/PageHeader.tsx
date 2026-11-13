
import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore, type ReactNode } from 'react';
import { useAppearance } from '@/state/appearance';

const systemTheme = matchMedia('(prefers-color-scheme: dark)');

function subscribeTheme(listener: () => void) {
  systemTheme.addEventListener('change', listener);
  return () => systemTheme.removeEventListener('change', listener);
}

function ThemeButton() {
  const { theme, setTheme } = useAppearance();
  const systemDark = useSyncExternalStore(subscribeTheme, () => systemTheme.matches);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  return (
    <button type="button" className="appearance-button" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

/** The page title row (report §1, `.header-nav`). */
export function PageHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="page-heading mx-(--body-gutter) flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <h1 className="type-header-emphasized">{title}</h1>
      <div className="ml-auto flex items-center gap-3">
        {action}
        <ThemeButton />
      </div>
    </div>
  );
}
