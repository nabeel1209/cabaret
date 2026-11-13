import { useState } from 'react';

export function PartyAvatar({ name, url, size = 24 }: { name: string; url?: string | null; size?: number }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const className = 'inline-grid shrink-0 place-items-center rounded-full bg-quaternary object-cover type-callout-emphasized text-secondary';
  const style = { width: size, height: size };

  return url && url !== failedUrl ? (
    <img className={className} style={style} src={url} alt="" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />
  ) : (
    <span className={className} style={style} aria-hidden="true">{Array.from(name.trim())[0]?.toUpperCase() || '?'}</span>
  );
}
