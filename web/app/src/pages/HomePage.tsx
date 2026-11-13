import { ChevronRight, Moon, Puzzle, Sun } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import listeningRoom from '@/assets/listening-room.jpg';
import { PageHeader } from '@/components/PageHeader';
import { PrefetchLink } from '@/components/PrefetchLink';
import { PlayIcon } from '@/components/icons/Transport';
import { Artwork } from '@/components/music/Artwork';
import { hrefFor } from '@/components/music/links';
import { SquareLockup } from '@/components/music/Lockups';
import { playList } from '@/components/music/play';
import { Shelves, trackItem } from '@/components/music/ShelfView';
import { EmptyState, LoadError, LoadMoreError } from '@/components/music/States';
import { useHome, useLibrary, usePlaylist, useYouTubeReady } from '@/data/music/queries';
import type { MusicItem, Track } from '@/data/music/types';
import { useExtension } from '@/extension/useExtension';
import { isMobileBrowser } from '@/lib/platform';
import { useAppearance } from '@/state/appearance';
import { HomeSkeleton } from '@/skeletons/PageSkeletons';
import { ShelfSkeleton } from '@/skeletons/ShelfSkeleton';

const RECENT_TITLE = 'Recently Played';
const RECENT_LIMIT = 20;
const RECENT_SOURCE = { title: RECENT_TITLE, type: 'home' as const };
const systemTheme = matchMedia('(prefers-color-scheme: dark)');

function subscribeTheme(listener: () => void) {
  systemTheme.addEventListener('change', listener);
  return () => systemTheme.removeEventListener('change', listener);
}

function HomeHeading() {
  const theme = useAppearance((s) => s.theme);
  const setTheme = useAppearance((s) => s.setTheme);
  const systemDark = useSyncExternalStore(subscribeTheme, () => systemTheme.matches);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  return <PageHeader title="Home" action={
    <button className="appearance-button" aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme(dark ? 'light' : 'dark')}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  } />;
}

function HomeSetup() {
  return (
    <section className="home-setup" aria-labelledby="home-setup-title">
      <div className="home-setup-copy">
        <span className="appearance-button" aria-hidden="true"><Puzzle size={22} /></span>
        <h2 id="home-setup-title">Set up BitChord</h2>
        <p>Install the browser extension to browse and play YouTube Music in BitChord.</p>
        <PrefetchLink to="/extension" className="primary-action self-start">Get the Extension <ChevronRight size={16} /></PrefetchLink>
        <p className="type-callout-medium">Already installed? Reload BitChord to reconnect.</p>
      </div>
      <img className="home-setup-art" src={listeningRoom} alt="" width={1312} height={437} />
    </section>
  );
}

function FeaturedPlaylist({ item }: { item: MusicItem }) {
  const playlist = usePlaylist(item.id);
  const header = playlist.data?.pages[0]?.header;
  const tracks = playlist.data?.pages.flatMap((page) => page.tracks) ?? [];
  const to = hrefFor(item);
  if (!header || !tracks.length || !to) return null;
  return (
    <section className="home-feature" aria-labelledby="featured-playlist-title">
      <Artwork src={item.thumbnail} displayWidth={1080} aspect={1080 / 368} className="home-feature-art" eager />
      <div className="home-feature-copy">
        <p className="type-callout-emphasized">Featured playlist</p>
        <h2 id="featured-playlist-title">{header.title}</h2>
        {(header.description || item.subtitle) && <p className="line-clamp-2 type-body-tall">{header.description || item.subtitle}</p>}
        <div className="flex flex-wrap gap-2">
          <button className="primary-action" onClick={() => playList(tracks, 0, { source: { title: header.title, type: 'playlist', id: item.id }, fallbackArtwork: item.thumbnail })}>
            <PlayIcon size={18} /> Play playlist
          </button>
          <PrefetchLink to={to} className="secondary-action">View playlist <ChevronRight size={15} /></PrefetchLink>
        </div>
      </div>
    </section>
  );
}

/**
 * The account's listening history, newest first, one row per song
 * (YtMusicRepository.recentlyPlayed): the first 20, signed in only. The same
 * query as Library's Recently Played, so either page warms the other.
 */
function useRecentlyPlayed(): Track[] {
  const history = useLibrary('recent');
  const first = history.data?.pages[0]?.data.tracks ?? [];
  const seen = new Set<string>();
  return first.filter((t) => !seen.has(t.videoId) && seen.add(t.videoId)).slice(0, RECENT_LIMIT);
}

/** YouTube Music's home feed, as Apple's Home: shelf after shelf, more as you scroll. */
export default function HomePage() {
  const { missing } = useYouTubeReady();
  const extension = useExtension();
  const home = useHome();
  const recent = useRecentlyPlayed();
  const sentinel = useRef<HTMLDivElement>(null);

  // Loads the next shelves before the bottom comes into view; after a failed
  // page it waits for Try Again rather than retrying on every scroll.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !home.hasNextPage || home.isFetchNextPageError) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !home.isFetchingNextPage) void home.fetchNextPage();
      },
      { root: document.getElementById('scrollable-page'), rootMargin: '600px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [home.hasNextPage, home.isFetchingNextPage, home.isFetchNextPageError, home.fetchNextPage]);

  if (extension.state !== 'present' && isMobileBrowser()) {
    return <><HomeHeading /><EmptyState title="Listen with the Android app" detail="This browser can’t install the BitChord extension." /></>;
  }
  if (missing) {
    return (
      <>
        <HomeHeading />
        <HomeSetup />
      </>
    );
  }
  // Only a failed first page replaces the feed; a later one is shown under it.
  if (home.isError && !home.data) {
    return (
      <>
        <HomeHeading />
        <LoadError error={home.error} onRetry={() => void home.refetch()} />
      </>
    );
  }
  if (!home.data) return <HomeSkeleton />;

  // YouTube's feed can carry its own, older Recently Played; the history wins, as on the phone.
  const shelves = home.data.pages
    .flatMap((page) => page.data)
    .filter((shelf) => !(recent.length > 0 && shelf.title.trim().toLowerCase() === RECENT_TITLE.toLowerCase()));
  const featured = home.data.pages[0]?.data.flatMap((shelf) => shelf.items)
    .find((item) => item.kind === 'playlist' && item.id && item.thumbnail);
  return (
    <>
      <HomeHeading />
      {featured && <FeaturedPlaylist key={featured.id} item={featured} />}
      {recent.length > 0 && (
        <section className="home-recent" aria-labelledby="recent-title">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="recent-title" className="type-large-title-emphasized">{RECENT_TITLE}</h2>
            <PrefetchLink to="/library/recent" className="secondary-action text-key">View history <ChevronRight size={15} /></PrefetchLink>
          </div>
          <ul className="home-recent-grid">
            {recent.slice(0, 4).map((track, index) => (
              <li key={track.videoId}>
                <SquareLockup item={{ ...trackItem(track), subtitle: track.artists.map((artist) => artist.name).join(', ') }}
                  aspect={5 / 3} width={320} onPlay={() => playList(recent, index, { source: RECENT_SOURCE })} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {!featured && !recent.length && !shelves.length && <EmptyState title="No recommendations yet" detail="Search for music or check back later." />}
      <Shelves shelves={shelves} />
      <div ref={sentinel} />
      {home.isFetchingNextPage && <ShelfSkeleton kind="square" />}
      {home.isFetchNextPageError && <LoadMoreError onRetry={() => void home.fetchNextPage()} />}
    </>
  );
}
