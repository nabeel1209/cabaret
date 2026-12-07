import { useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { SkeletonBlock, SkeletonLine } from '@/components/Skeleton';
import { categoryGrid, categoryHeading, categorySection, filters, searchBar, searchFilterRow, sectionTitle, top, topCard, topGrid, topText } from '@/components/music/searchLayout';
import { ShelfSkeleton } from './ShelfSkeleton';

export function CategorySkeleton() {
  return (
    <section className={categorySection} aria-busy="true" aria-label="Loading categories">
      <div className={categoryHeading}><SkeletonLine lineHeight={22} fontSize={17} width={160} /></div>
      <ul className={categoryGrid} aria-hidden="true">
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i}>
            <SkeletonBlock aspectRatio="16 / 9" radius="var(--radius-artwork-large)" />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ResultsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading search results">
      <div className={searchFilterRow} aria-hidden="true">
        {filters.map(([key, label]) => (
          <div key={key} className="filter-chip">
            <span className="invisible">{label}</span>
          </div>
        ))}
      </div>
      <div className={sectionTitle}><SkeletonLine lineHeight={28} fontSize={22} width={130} /></div>
      <div className={topGrid} aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className={topCard}>
            <div className={top}>
              <SkeletonBlock aspectRatio="1" radius="var(--radius-artwork-small)" />
              <div className={topText}>
                <SkeletonLine lineHeight={20} fontSize={15} width="70%" />
                <SkeletonLine lineHeight={15} fontSize={12} width="40%" />
              </div>
            </div>
          </div>
        ))}
      </div>
      <ShelfSkeleton kind="circle" />
      <ShelfSkeleton kind="square" />
    </div>
  );
}

export function SearchSkeleton() {
  const [params] = useSearchParams();
  return (
    <>
      <PageHeader title="Search" />
      <div className={searchBar} aria-hidden="true">
        <SkeletonBlock width="100%" height="var(--music-search-height)" radius="var(--radius-pill)" />
      </div>
      {params.get('q') ? <ResultsSkeleton /> : <CategorySkeleton />}
    </>
  );
}
