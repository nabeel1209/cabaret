import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { DetailHeader } from '@/components/music/DetailHeader';
import { playTrack } from '@/components/music/play';
import { LoadError, NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { fetchTrackLinks } from '@/data/music/api';
import { useYouTubeReady } from '@/data/music/queries';
import { AlbumSkeleton } from '@/skeletons/PageSkeletons';

/** A stable landing page for a shared song; playback starts on an explicit click. */
export default function SongPage() {
  const id = useParams().id ?? '';
  const { missing, ready } = useYouTubeReady();
  const song = useQuery({
    queryKey: ['music', 'shared-song', id],
    queryFn: async () => {
      const track = await fetchTrackLinks(id);
      if (!track) throw new Error('This song is unavailable.');
      return { ...track, videoId: id };
    },
    enabled: ready && !!id,
  });
  if (missing) return <NeedsExtension />;
  if (song.isError) return <LoadError error={song.error} onRetry={() => void song.refetch()} />;
  if (!song.data) return <AlbumSkeleton />;
  const track = song.data;
  return (
    <>
      <DetailHeader
        info={{ title: track.title, subtitle: track.isVideo ? 'Music Video' : 'Song', meta: '', description: null,
          thumbnail: track.thumbnail, artists: track.artists, explicit: track.explicit, library: null }}
        canPlay
        onPlay={() => playTrack(track)}
        onShuffle={() => playTrack(track)}
        shareTarget={{ kind: track.isVideo ? 'video' : 'song', id, title: track.title }}
      />
      <TrackList tracks={[track]} variant="playlist" source={{ title: track.title, type: 'other', id }} />
    </>
  );
}
