export interface MoodPlaylistTrack {
  title: string;
  artist: string;
}

export interface MoodPlaylistImport {
  id: string;
  title: string;
  mood: string;
  tracks: MoodPlaylistTrack[];
}

export const moodPlaylistPath: '/playlists/local';
export const moodPlaylistLimits: Readonly<{ title: number; mood: number; trackText: number; tracks: number }>;
export function encodeMoodPlaylist(playlist: MoodPlaylistImport): string;
export function decodeMoodPlaylist(payload: string): MoodPlaylistImport | null;
