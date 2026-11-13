import type { PublicSpotifyPlaylist, SpotifyTrack } from '@bitchord/shared/bridge';

interface EmbedTrack {
  uri?: string;
  title?: string;
  subtitle?: string;
  duration?: number;
}

interface EmbedPlaylist {
  name?: string;
  title?: string;
  trackList?: EmbedTrack[];
}

export function parsePublicSpotifyPlaylist(html: string): PublicSpotifyPlaylist {
  const json = html.match(/<script\b[^>]*\sid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)?.[1];
  if (!json) throw new Error('Could not read this Spotify playlist. Make sure it is public.');
  const { props } = JSON.parse(json) as {
    props?: { pageProps?: { state?: { data?: { entity?: EmbedPlaylist } }; entity?: EmbedPlaylist } };
  };
  const page = props?.pageProps;
  const playlist = page?.state?.data?.entity ?? page?.entity;
  if (!Array.isArray(playlist?.trackList)) throw new Error('Could not read this Spotify playlist. Make sure it is public.');
  const tracks = playlist.trackList.flatMap((item): SpotifyTrack[] => {
    const id = typeof item?.uri === 'string' && /^spotify:track:([A-Za-z0-9]{22})$/.exec(item.uri)?.[1];
    const title = typeof item?.title === 'string' ? item.title.trim() : '';
    if (!id || !title) return [];
    return [{
      id, title,
      artist: typeof item.subtitle === 'string' ? item.subtitle.trim() : '',
      durationMs: Number.isFinite(item.duration) && item.duration! > 0 ? item.duration! : 0,
      album: null, imageUrl: null,
    }];
  });
  return {
    name: playlist.name?.trim() || playlist.title?.trim() || 'Imported Spotify Playlist',
    tracks,
    // Spotify's public embed can stop at its first 100 entries.
    mayBeTruncated: playlist.trackList.length >= 100,
  };
}

export async function fetchPublicSpotifyPlaylist(id: string): Promise<PublicSpotifyPlaylist> {
  if (typeof id !== 'string' || !/^[A-Za-z0-9]{22}$/.test(id)) throw new Error('Invalid Spotify playlist ID.');
  const response = await fetch(`https://open.spotify.com/embed/playlist/${id}`, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Could not open this public Spotify playlist (HTTP ${response.status}).`);
  return parsePublicSpotifyPlaylist(await response.text());
}
