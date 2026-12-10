import { Link2, ListPlus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { CircleLockup, SquareLockup, VideoLockup } from '@/components/music/Lockups';
import { LibraryPlaylistCard } from '@/components/music/PlaylistActions';
import { EmptyState, LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { isLibrarySection, isSystemPlaylist, LIBRARY_SECTIONS } from '@/data/music/library';
import { moodPlaylistPastePath } from '@/data/music/localPlaylists';
import { useLibrary, useSignedIn, useYouTubeReady } from '@/data/music/queries';
import { useYtAuth } from '@/extension/useYtAuth';
import { LibrarySkeleton } from '@/skeletons/PageSkeletons';
import { seeAllGrid, seeAllTracks } from './pageStyles';

/** Asks for the next page when [target] scrolls into view. */
function useLoadMore(onVisible: (() => void) | null) {
  const target = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = target.current;
    if (!node || !onVisible) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && onVisible(), {
      rootMargin: '600px 0px',
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [onVisible]);
  return target;
}

/** A library section (prompt §5.3): Recently Played, Artists, Albums, Songs, Made for You, All Playlists. */
export default function LibraryPage() {
  const section = useParams().section ?? '';
  const { missing } = useYouTubeReady();
  const auth = useYtAuth();
  const signedIn = useSignedIn();
  const library = useLibrary(isLibrarySection(section) ? section : 'playlists');
  const loadMore = useLoadMore(
    library.hasNextPage && !library.isFetchingNextPage && !library.isFetchNextPageError
      ? () => void library.fetchNextPage()
      : null,
  );

  if (!isLibrarySection(section)) return <Navigate to="/home" replace />;
  const title = LIBRARY_SECTIONS[section].title;
  const playlistHeader = section === 'playlists' ? (
    <PageHeader title={title} action={
      <div className="flex flex-wrap gap-2">
        <Link to={moodPlaylistPastePath} className="secondary-action">
          <Link2 size={17} aria-hidden="true" />
          Import from MCP
        </Link>
        <Link to="/spotify/import" className="primary-action">
          <ListPlus size={17} aria-hidden="true" />
          Import from Spotify
        </Link>
      </div>
    } />
  ) : null;
  const header = playlistHeader ?? <PageHeader title={title} />;
  if (missing) return <>{playlistHeader}<NeedsExtension what="your library" /></>;
  if (auth.state === 'ready' && !signedIn) {
    return (
      <>
        {header}
        <EmptyState
          title="Sign in to see your library"
          detail="Cabaret uses the YouTube Music account this browser is signed in to. Sign in on music.youtube.com, then come back."
        />
      </>
    );
  }
  if (library.isError && !library.data) {
    return <>{playlistHeader}<LoadError error={library.error} onRetry={() => void library.refetch()} /></>;
  }
  if (!library.data) return <LibrarySkeleton header={header} />;

  const grid = library.data.pages.flatMap((page) => page.data.grid);
  const tracks = library.data.pages.flatMap((page) => page.data.tracks);
  return (
    <>
      {header}
      {!grid.length && !tracks.length && <EmptyState title="Nothing here yet" />}
      {grid.length > 0 && (
        <ul className={seeAllGrid} data-wide={grid.every((i) => i.wide) || undefined}>
          {grid.map((item, i) => {
            const key = `${item.id}-${i}`;
            const card = item.kind === 'artist' ? <CircleLockup item={item} />
              : item.wide ? <VideoLockup item={item} /> : <SquareLockup item={item} />;
            if (section === 'playlists' && item.kind === 'playlist' && !isSystemPlaylist(item.id)) {
              return <LibraryPlaylistCard key={key} id={item.id} title={item.title}>{card}</LibraryPlaylistCard>;
            }
            return <li key={key}>{card}</li>;
          })}
        </ul>
      )}
      {tracks.length > 0 && (
        <div className={seeAllTracks}>
          <TrackList
            tracks={tracks}
            variant="playlist"
            source={{ title, type: 'library', id: section }}
            onNearEnd={
              library.hasNextPage && !library.isFetchingNextPage && !library.isFetchNextPageError
                ? () => void library.fetchNextPage()
                : undefined
            }
          />
        </div>
      )}
      {grid.length > 0 && <div ref={loadMore} aria-hidden="true" />}
      {library.isFetchNextPageError && <LoadMoreError onRetry={() => void library.fetchNextPage()} />}
    </>
  );
}
