import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { matchPath } from 'react-router';
import { prefetchPageData } from '@/data/music/queries';
import {
  AlbumSkeleton,
  ArtistSkeleton,
  HomeSkeleton,
  NewSkeleton,
  BrowseSkeleton,
  LibrarySkeleton,
  PlaylistSkeleton,
  SpotifySkeleton,
} from '@/skeletons/PageSkeletons';
import { SearchSkeleton } from '@/skeletons/SearchSkeleton';
import { AudioSourcesSkeleton, DiscordSkeleton, ExtensionSkeleton, ListenTogetherSkeleton, SettingsSkeleton, SpotifyImportSkeleton } from '@/skeletons/SettingsSkeleton';
import { PageHeader } from '@/components/PageHeader';

type PageModule = { default: ComponentType };

interface PageRoute {
  path: string;
  load: () => Promise<PageModule>;
  skeleton: ReactNode;
}

/**
 * Every page, lazy-loaded behind its own skeleton (prompt §3). `load` is kept
 * so links can warm a route's chunk on hover or focus, before the click.
 */
export const pages: PageRoute[] = [
  { path: '/home', load: () => import('@/pages/HomePage'), skeleton: <HomeSkeleton /> },
  { path: '/new', load: () => import('@/pages/NewPage'), skeleton: <NewSkeleton /> },
  { path: '/search', load: () => import('@/pages/SearchPage'), skeleton: <SearchSkeleton /> },
  { path: '/album/:id', load: () => import('@/pages/AlbumPage'), skeleton: <AlbumSkeleton /> },
  { path: '/artist/:id', load: () => import('@/pages/ArtistPage'), skeleton: <ArtistSkeleton /> },
  { path: '/playlist/:id', load: () => import('@/pages/PlaylistPage'), skeleton: <PlaylistSkeleton /> },
  { path: '/browse/:id', load: () => import('@/pages/BrowsePage'), skeleton: <BrowseSkeleton /> },
  { path: '/library/:section', load: () => import('@/pages/LibraryPage'), skeleton: <LibrarySkeleton /> },
  { path: '/spotify', load: () => import('@/pages/SpotifyPage'), skeleton: <SpotifySkeleton /> },
  { path: '/spotify/import', load: () => import('@/pages/SpotifyImportPage'), skeleton: <SpotifyImportSkeleton /> },
  { path: '/spotify/playlist/:id', load: () => import('@/pages/SpotifyPlaylistPage'), skeleton: <PlaylistSkeleton /> },
  { path: '/settings', load: () => import('@/pages/SettingsPage'), skeleton: <SettingsSkeleton /> },
  { path: '/settings/audio-sources', load: () => import('@/pages/AudioSourceSettings'), skeleton: <AudioSourcesSkeleton /> },
  { path: '/settings/discord', load: () => import('@/pages/DiscordSettingsPage'), skeleton: <DiscordSkeleton /> },
  { path: '/settings/listen-together', load: () => import('@/pages/ListenTogetherPage'), skeleton: <ListenTogetherSkeleton /> },
  { path: '/invite/:code', load: () => import('@/pages/ListenTogetherPage'), skeleton: <ListenTogetherSkeleton /> },
  { path: '/extension', load: () => import('@/pages/ExtensionPage'), skeleton: <ExtensionSkeleton /> },
  { path: '/debug', load: () => import('@/pages/DebugPage'), skeleton: <PageHeader title="Debug" /> },
];

export const notFound: PageRoute = { path: '*', load: () => import('@/pages/NotFoundPage'), skeleton: <PageHeader title="Page not found" /> };

export function pageElement({ load, skeleton }: PageRoute) {
  const Page = lazy(load);
  return (
    <Suspense fallback={skeleton}>
      <Page />
    </Suspense>
  );
}

/** Warms the chunk, and the first query, for whatever page `href` leads to. Safe to call repeatedly. */
export function preloadRoute(href: string): void {
  const pathname = href.split(/[?#]/)[0] ?? href;
  const page = pages.find((p) => matchPath(p.path, pathname));
  void page?.load().catch(() => {
    // A failed prefetch is retried by the real navigation.
  });
  prefetchPageData(pathname);
}
