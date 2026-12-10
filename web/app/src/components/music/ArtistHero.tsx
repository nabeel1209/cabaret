import type { ReactNode } from 'react';
import { PageBack } from '@/components/PageBack';

export const artistHeroAspect = 1165 / 604;
export const artistNameType = 'type-header-emphasized text-[clamp(28px,4vw,48px)] leading-[1.1]';

export function ArtistHero({ artwork, children }: { artwork: ReactNode; children: ReactNode }) {
  return (
    <header className="relative max-h-[56vh] overflow-hidden">
      {artwork}
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_45%,color-mix(in_srgb,var(--pageBG)_70%,transparent)_80%,var(--pageBG)_100%)]"
        aria-hidden="true"
      />
      <PageBack overArtwork />
      <div className="absolute inset-x-0 bottom-6 flex flex-col items-center gap-1.5 px-(--body-gutter) text-center">
        {children}
      </div>
    </header>
  );
}
