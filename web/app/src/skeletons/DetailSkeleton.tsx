import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { detailActions, detailArtworkWidth, detailHeaderLayout, detailHeadings } from '@/components/music/detailLayout';
import { TrackListHeader } from '@/components/music/TrackListHeader';
import { cell, ROW_HEIGHT, rowVariant, secondary, tertiary, time, type Variant } from '@/components/music/trackListLayout';

export function TrackListSkeleton({ variant, rows = 10 }: { variant: Variant; rows?: number }) {
  const playlist = variant === 'playlist';
  return (
    <div className="mx-(--body-gutter) type-callout text-secondary" aria-hidden="true">
      {playlist && <TrackListHeader />}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`grid items-center border-t-[0.5px] border-t-divider ${rowVariant[variant]}`} style={{ height: ROW_HEIGHT[variant] }}>
          <div className={`${cell} gap-2.5`}>
            <div className={`grid w-(--track-art-size) shrink-0 place-items-center${playlist ? ' ms-[7px]' : ''}`}>
              {playlist ? (
                <SkeletonBlock width="100%" aspectRatio="1" radius="var(--radius-artwork-small)" />
              ) : (
                <SkeletonLine lineHeight={18} fontSize={13} width={12} />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <SkeletonLine lineHeight={18} fontSize={13} width={`${40 + ((i * 37) % 35)}%`} />
            </div>
          </div>
          {playlist && (
            <>
              <div className={secondary}><SkeletonLine lineHeight={18} fontSize={13} width="62%" style={{ width: '100%' }} /></div>
              <div className={tertiary}><SkeletonLine lineHeight={18} fontSize={13} width="55%" style={{ width: '100%' }} /></div>
            </>
          )}
          <div className={`${cell} ${time[variant]}`}>
            <SkeletonLine lineHeight={18} fontSize={13} width={30} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Keep the action row in the same grid area as the loaded header, including on mobile. */
export function DetailSkeleton({ variant = 'album' }: { variant?: Variant }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className={detailHeaderLayout} aria-hidden="true">
        <SkeletonBlock className={`${detailArtworkWidth} self-start [grid-area:artwork]`} aspectRatio="1" radius="var(--radius-artwork-large)" />
        <div className={`${detailHeadings} w-full max-md:[&>div]:w-full max-md:[&>div]:justify-center`}>
          <SkeletonLine lineHeight={38} fontSize={32} width="min(224px, 100%)" />
          <SkeletonLine lineHeight={22} fontSize={17} width="min(144px, 85%)" />
          <SkeletonLine lineHeight={15} fontSize={12} width={90} style={{ marginTop: 4 }} />
        </div>
        <div className={detailActions}>
          <SkeletonBlock width={78} height="var(--control-height)" radius="var(--radius-pill)" />
          <SkeletonBlock width={96} height="var(--control-height)" radius="var(--radius-pill)" />
        </div>
      </div>
      <TrackListSkeleton variant={variant} />
    </div>
  );
}
