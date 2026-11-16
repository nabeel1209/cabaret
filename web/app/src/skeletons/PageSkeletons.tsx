import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { isLibrarySection, LIBRARY_SECTIONS } from '@/data/music/library';
import { seeAllGrid, seeAllTracks } from '@/pages/pageStyles';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { DetailSkeleton, TrackListSkeleton } from './DetailSkeleton';
import { ShelfItemSkeleton, ShelfSkeleton } from './ShelfSkeleton';

// Route fallbacks. They live in the main bundle, so a route's skeleton shows
// before its own chunk has loaded. The title is real text: it's known up front.

export function HomeSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="Home" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="tracks" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="square" />
    </div>
  );
}

export function NewSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="New" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="tracks" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="video" />
    </div>
  );
}

export function AlbumSkeleton() {
  return <DetailSkeleton />;
}

export function PlaylistSkeleton() {
  return <DetailSkeleton variant="playlist" />;
}

export function ArtistSkeleton() {
  return (
    <div aria-busy="true">
      {/* The artist hero is ~1.93:1 of the content column (604px tall at 1165px). */}
      <div className="relative aspect-[1165/604] max-h-[56vh] overflow-hidden">
        <SkeletonBlock className="size-full" radius={0} />
        <div className="absolute inset-x-0 bottom-6 flex flex-col items-center gap-1.5 px-(--body-gutter)">
          <SkeletonLine lineHeight={42} fontSize={32} width="min(220px, 60vw)" />
          <SkeletonLine lineHeight={18} fontSize={12} width={108} />
          <SkeletonBlock className="mt-2 size-11" radius="50%" />
        </div>
      </div>
      <ShelfSkeleton kind="tracks" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="square" />
      <ShelfSkeleton kind="circle" />
    </div>
  );
}

export function CollectionSkeleton({ kind = 'square' }: { kind?: 'square' | 'circle' | 'video' }) {
  return (
    <ul className={seeAllGrid} data-wide={kind === 'video' || undefined} aria-hidden="true">
      {Array.from({ length: 12 }, (_, i) => (
        <li key={i}><ShelfItemSkeleton kind={kind} /></li>
      ))}
    </ul>
  );
}

export function BrowseSkeleton() {
  return (
    <div aria-busy="true">
      <PageHeader title="Browse" />
      <CollectionSkeleton />
    </div>
  );
}

export function LibrarySkeleton({ header }: { header?: ReactNode }) {
  const { section = '' } = useParams();
  if (!isLibrarySection(section)) return null;
  return (
    <div aria-busy="true">
      {header ?? <PageHeader title={LIBRARY_SECTIONS[section].title} action={section === 'playlists' ? <ImportActionSkeleton /> : undefined} />}
      {section === 'recent' || section === 'songs' ? (
        <div className={seeAllTracks}><TrackListSkeleton variant="playlist" /></div>
      ) : (
        <CollectionSkeleton kind={section === 'artists' ? 'circle' : 'square'} />
      )}
    </div>
  );
}

export function SpotifySkeleton({ header }: { header?: ReactNode }) {
  return (
    <div aria-busy="true">
      {header ?? (
        <>
          <PageHeader title="Spotify" />
          <div className="mx-(--body-gutter) my-3 inline-block"><SkeletonLine lineHeight={16} fontSize={13} width={116} /></div>
        </>
      )}
      <CollectionSkeleton />
    </div>
  );
}

function ImportActionSkeleton() {
  return <SkeletonBlock width={155} height="var(--control-height)" radius="var(--radius-pill)" />;
}

export function FeaturedPlaylistSkeleton() {
  return (
    <section className="home-feature" aria-busy="true" aria-label="Loading featured playlist">
      <div className="home-feature-art"><SkeletonBlock className="size-full" radius={0} /></div>
      <div className="home-feature-copy">
        <SkeletonLine lineHeight={15} fontSize={12} width={106} />
        <SkeletonLine lineHeight={26} fontSize={22} width="85%" />
        <SkeletonLine lineHeight={18} fontSize={13} width="70%" />
        <div className="flex flex-wrap gap-2">
          <SkeletonBlock width={104} height="var(--control-height)" radius="var(--radius-pill)" />
          <SkeletonBlock width={102} height="var(--control-height)" radius="var(--radius-pill)" />
        </div>
      </div>
    </section>
  );
}
