export interface ShareTarget {
  kind: 'song' | 'video' | 'episode' | 'album' | 'playlist' | 'artist' | 'podcast' | 'browse';
  id: string;
  title: string;
  params?: string | null;
}

/** Use the current deployment so links work on both hosted and local installs. */
export function shareLinks(target: ShareTarget, origin: string) {
  const id = encodeURIComponent(target.id);
  let appPath: string;
  let youtubePath: string;
  switch (target.kind) {
    case 'song':
    case 'video':
    case 'episode':
      appPath = `/song/${id}`;
      youtubePath = `/watch?v=${id}`;
      break;
    case 'playlist':
      appPath = `/playlist/${id}`;
      youtubePath = `/playlist?list=${encodeURIComponent(target.id.replace(/^VL/, ''))}`;
      break;
    case 'album':
      appPath = `/album/${id}`;
      youtubePath = `/browse/${id}`;
      break;
    case 'artist':
      appPath = `/artist/${id}`;
      youtubePath = `/channel/${id}`;
      break;
    default: {
      const query = target.params ? `?params=${encodeURIComponent(target.params)}` : '';
      appPath = `/browse/${id}${query}`;
      youtubePath = `/browse/${id}${query}`;
    }
  }
  return { app: new URL(appPath, origin).href, youtube: `https://music.youtube.com${youtubePath}` };
}
