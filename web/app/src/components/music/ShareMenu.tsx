import { ChevronLeft, Copy, Share2 } from 'lucide-react';
import { useState } from 'react';
import { Menu, MenuHeader, MenuItem, MenuSeparator, useMenuTrigger } from '@/components/Menu';
import { shareLinks, type ShareTarget } from './shareLinks';

export function ShareChoices({ target, onBack }: { target: ShareTarget; onBack?: () => void }) {
  const links = shareLinks(target, window.location.origin);
  const [result, setResult] = useState<{ url: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function share(url: string) {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      if (navigator.share) {
        await navigator.share({ title: target.title, url });
        setResult({ url, message: 'Link shared.' });
      } else {
        await navigator.clipboard.writeText(url);
        setResult({ url, message: 'Link copied.' });
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) {
        setResult({ url, message: 'Select and copy the link below.' });
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {onBack && <><MenuItem icon={<ChevronLeft size={14} />} onSelect={onBack}>Back</MenuItem><MenuSeparator /></>}
      <MenuHeader>Share Link</MenuHeader>
      <MenuItem icon={<Share2 size={15} />} disabled={busy} onSelect={() => void share(links.youtube)}>YouTube Music</MenuItem>
      <MenuItem icon={<Copy size={15} />} disabled={busy} onSelect={() => void share(links.app)}>Cabaret</MenuItem>
      {result && (
        <div className="space-y-2 px-2 py-2 type-callout text-secondary">
          <p role="status">{result.message}</p>
          <input aria-label="Share link" className="text-field w-full type-callout" readOnly value={result.url} onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
    </>
  );
}

export function ShareButton({ target, className }: { target: ShareTarget; className?: string }) {
  const menu = useMenuTrigger();
  return (
    <>
      <button type="button" className={className ?? 'secondary-action'} aria-label={`Share ${target.title}`} title="Share" {...menu.trigger}>
        <Share2 size={17} />
        <span>Share</span>
      </button>
      {menu.origin && <Menu {...menu.origin} label={`Share ${target.title}`} onClose={menu.close}><ShareChoices target={target} /></Menu>}
    </>
  );
}
