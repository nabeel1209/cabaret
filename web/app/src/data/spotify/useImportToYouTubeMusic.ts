import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { createPlaylist, type PlaylistPrivacy } from '@/data/music/api';
import { queryClient } from '@/lib/queryClient';

export function useImportToYouTubeMusic() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: ({ title, videoIds, privacy }: { title: string; videoIds: string[]; privacy?: PlaylistPrivacy }) =>
      createPlaylist(title, videoIds, 'Imported from Spotify with BitChord', privacy),
    onSuccess: (playlistId) => {
      const browseId = playlistId.startsWith('VL') ? playlistId : `VL${playlistId}`;
      void queryClient.invalidateQueries({ queryKey: ['music', 'library'] });
      navigate(`/playlist/${encodeURIComponent(browseId)}`, { state: { fromSpotifyImport: true } });
    },
  });
}
