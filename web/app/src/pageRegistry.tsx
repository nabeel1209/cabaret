import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { matchPath } from 'react-router';
import { moodPlaylistPath } from '@bitchord/shared/mood-playlist';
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
import { PageBack, type PageBackTarget } from '@/components/PageBack';
import { WATCH_PATH } from '@/watch/room';

type PageModule = { default: ComponentType };

interface PageRoute {
  path: string;
  load: () => Promise<PageModule>;
  skeleton: ReactNode;
  back?: PageBackTarget;
}

const backToHome = { fallback: '/home' };
const backToSettings = { to: '/settings', label: 'Settings' };

/**
 * Every page, lazy-loaded behind its own skeleton (prompt §3). `load` is kept
 * so links can warm a route's chunk on hover or focus, before the click.
 */
export const pages: PageRoute[] = [
  { path: '/home', load: () => import('@/pages/HomePage'), skeleton: <HomeSkeleton /> },
  { path: '/new', load: () => import('@/pages/NewPage'), skeleton: <NewSkeleton /> },
  { path: '/search', load: () => import('@/pages/SearchPage'), skeleton: <SearchSkeleton /> },
  { path: '/song/:id', load: () => import('@/pages/SongPage'), skeleton: <AlbumSkeleton />, back: backToHome },
  { path: '/album/:id', load: () => import('@/pages/AlbumPage'), skeleton: <AlbumSkeleton />, back: backToHome },
  { path: '/artist/:id', load: () => import('@/pages/ArtistPage'), skeleton: <ArtistSkeleton /> },
  { path: '/playlist/:id', load: () => import('@/pages/PlaylistPage'), skeleton: <PlaylistSkeleton />, back: backToHome },
  { path: moodPlaylistPath, load: () => import('@/pages/LocalPlaylistsPage'), skeleton: <PageHeader title="Local Playlists" /> },
  { path: '/browse/:id', load: () => import('@/pages/BrowsePage'), skeleton: <BrowseSkeleton />, back: backToHome },
  { path: '/library/:section', load: () => import('@/pages/LibraryPage'), skeleton: <LibrarySkeleton /> },
  { path: '/spotify', load: () => import('@/pages/SpotifyPage'), skeleton: <SpotifySkeleton /> },
  { path: '/spotify/import', load: () => import('@/pages/SpotifyImportPage'), skeleton: <SpotifyImportSkeleton />, back: { fallback: '/spotify' } },
  { path: '/spotify/playlist/:id', load: () => import('@/pages/SpotifyPlaylistPage'), skeleton: <PlaylistSkeleton />, back: { to: '/spotify', label: 'Spotify' } },
  { path: '/settings', load: () => import('@/pages/SettingsPage'), skeleton: <SettingsSkeleton /> },
  { path: '/settings/mcp', load: () => import('@/pages/McpSettingsPage'), skeleton: <PageHeader title="Playlist MCP" />, back: backToSettings },
  { path: '/settings/audio-sources', load: () => import('@/pages/AudioSourceSettings'), skeleton: <AudioSourcesSkeleton />, back: backToSettings },
  { path: '/settings/discord', load: () => import('@/pages/DiscordSettingsPage'), skeleton: <DiscordSkeleton />, back: backToSettings },
  { path: '/settings/listen-together', load: () => import('@/pages/ListenTogetherPage'), skeleton: <ListenTogetherSkeleton />, back: backToSettings },
  { path: '/invite/:code', load: () => import('@/pages/ListenTogetherPage'), skeleton: <ListenTogetherSkeleton />, back: { to: '/settings/listen-together', label: 'Listen Together' } },
  { path: WATCH_PATH, load: () => import('@/pages/WatchTogetherPage'), skeleton: <PageHeader title="Watch Together" /> },
  { path: `${WATCH_PATH}/:code`, load: () => import('@/pages/WatchTogetherPage'), skeleton: <PageHeader title="Watch Together" /> },
  { path: '/extension', load: () => import('@/pages/ExtensionPage'), skeleton: <ExtensionSkeleton /> },
  { path: '/debug', load: () => import('@/pages/DebugPage'), skeleton: <PageHeader title="Debug" /> },
];

export const notFound: PageRoute = { path: '*', load: () => import('@/pages/NotFoundPage'), skeleton: <PageHeader title="Page not found" /> };

export function pageElement({ load, skeleton, back }: PageRoute) {
  const Page = lazy(load);
  return (
    <>
      {back && <PageBack target={back} />}
      <Suspense fallback={skeleton}>
        <Page />
      </Suspense>
    </>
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
