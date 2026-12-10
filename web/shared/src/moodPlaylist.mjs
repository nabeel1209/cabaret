export const moodPlaylistPath = '/playlists/local';
export const moodPlaylistLimits = Object.freeze({ title: 120, mood: 160, trackText: 120, tracks: 100 });

const maxPayloadLength = 16000;

export function encodeMoodPlaylist({ id, title, mood, tracks }) {
  const json = JSON.stringify([1, id, title, mood, tracks.map(({ title, artist }) => [title, artist])]);
  const bytes = new TextEncoder().encode(json);
  if (Math.ceil(bytes.length * 4 / 3) > maxPayloadLength) throw new Error('This import link is too long. Use fewer songs.');
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function decodeMoodPlaylist(payload) {
  if (payload.length > maxPayloadLength || !/^[A-Za-z0-9_-]+$/.test(payload)) return null;
  try {
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const [version, id, title, mood, tracks] = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (version !== 1 || typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id) ||
        !validText(title, moodPlaylistLimits.title) || !validText(mood, moodPlaylistLimits.mood) ||
        !Array.isArray(tracks) || !tracks.length || tracks.length > moodPlaylistLimits.tracks ||
        !tracks.every((track) => Array.isArray(track) && track.length === 2 &&
          track.every((value) => validText(value, moodPlaylistLimits.trackText)))) return null;
    return {
      id,
      title: title.trim(),
      mood: mood.trim(),
      tracks: tracks.map(([title, artist]) => ({ title: title.trim(), artist: artist.trim() })),
    };
  } catch {
    return null;
  }
}

function validText(value, maxLength) {
  return typeof value === 'string' && value.length <= maxLength && value.trim().length > 0;
}
