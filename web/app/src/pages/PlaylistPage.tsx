import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import { DetailHeader } from '@/components/music/DetailHeader';
import { PlaylistActions } from '@/components/music/PlaylistActions';
import { playList, shuffleList } from '@/components/music/play';
import { LoadError, LoadMoreError, NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { deleteOwnedPlaylist, savePlaylistDetails, usePlaylist, useSignedIn, useYouTubeReady } from '@/data/music/queries';
import { PlaylistSkeleton } from '@/skeletons/PageSkeletons';
import { detailFooter } from './pageStyles';

/** A playlist (report §14): header, then the artwork track list, loading on as you scroll. */
export default function PlaylistPage() {
  const id = decodeURIComponent(useParams().id ?? '');
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const fromSpotifyImport = state?.fromSpotifyImport === true;
  const { missing, ready } = useYouTubeReady();
  const signedIn = useSignedIn();
  const playlist = usePlaylist(id, fromSpotifyImport);
  const header = playlist.data?.pages[0]?.header ?? null;
  const waitingForImport = fromSpotifyImport && !header?.tracks.length && !playlist.hasNextPage;
  const { fetchStatus, isSuccess, refetch } = playlist;

  useEffect(() => {
    if (fromSpotifyImport && !waitingForImport) {
      void navigate({ pathname, search, hash }, { replace: true });
    }
  }, [fromSpotifyImport, waitingForImport, navigate, pathname, search, hash]);

  useEffect(() => {
    // A library prefetch may already have accepted an empty playlist for this ID.
    if (waitingForImport && ready && isSuccess && fetchStatus === 'idle') void refetch();
  }, [waitingForImport, ready, isSuccess, fetchStatus, refetch]);

  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = playlist;
  const onNearEnd = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  if (missing) return <NeedsExtension />;
  if (waitingForImport) {
    if (playlist.isError && !playlist.isFetching) {
      return <LoadError error="Your playlist was saved. YouTube Music is still getting the songs ready." onRetry={() => void playlist.refetch()} />;
    }
    return (
      <>
        <p className="mx-(--body-gutter) mt-4 type-body text-secondary" role="status">Waiting for YouTube Music to load your songs…</p>
        <PlaylistSkeleton />
      </>
    );
  }
  if (playlist.isError && !playlist.data) return <LoadError error={playlist.error} onRetry={() => void playlist.refetch()} />;
  if (!playlist.data || !header) return <PlaylistSkeleton />;

  const tracks = playlist.data.pages.flatMap((page) => page.tracks);
  const context = { source: { title: header.title, type: 'playlist' as const, id } };
  return (
    <>
      <DetailHeader
        info={header}
        shareTarget={{ kind: 'playlist', id, title: header.title }}
        canPlay={tracks.length > 0}
        onPlay={() => playList(tracks, 0, context)}
        onShuffle={() => shuffleList(tracks, context)}
        extra={signedIn && header.owned && (
          <PlaylistActions
            key={id}
            title={header.title}
            description={header.description}
            onEdit={(edit) => savePlaylistDetails(id, edit)}
            onDelete={() => deleteOwnedPlaylist(id)}
            onDeleted={() => void navigate('/library/playlists', { replace: true })}
          />
        )}
      />
      <TrackList tracks={tracks} variant="playlist" onNearEnd={onNearEnd} source={context.source} />
      {isFetchingNextPage && <div className="flex justify-center py-5 type-callout text-secondary">Loading more songs…</div>}
      {playlist.isFetchNextPageError && <LoadMoreError onRetry={() => void fetchNextPage()} />}
      <footer className={detailFooter}>
        <p>{header.meta}</p>
      </footer>
    </>
  );
}
