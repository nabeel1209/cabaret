import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { Select } from '@/components/Select';
import { DetailHeader } from '@/components/music/DetailHeader';
import { PlaylistActions } from '@/components/music/PlaylistActions';
import { playList, shuffleList } from '@/components/music/play';
import { NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import type { PlaylistDetailsEdit, PlaylistPrivacy } from '@/data/music/api';
import { useSignedIn } from '@/data/music/queries';
import {
  deleteSpotifyImport, hasSpotifyImportServer, parseSpotifyPlaylistLink, previewSpotifyImport, readSpotifyImports, saveSpotifyImport, updateSpotifyImport,
  type ImportedPlaylist, type ImportPreview,
} from '@/data/spotify/importPlaylist';
import { useImportToYouTubeMusic } from '@/data/spotify/useImportToYouTubeMusic';
import { useExtension } from '@/extension/useExtension';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';

const action = 'primary-action';
const privacyOptions = [
  { value: 'PRIVATE', label: 'Private' },
  { value: 'UNLISTED', label: 'Unlisted' },
  { value: 'PUBLIC', label: 'Public' },
] as const;

function SavedPlaylist({ playlist, onEdit, onDelete }: {
  playlist: ImportedPlaylist;
  onEdit: (edit: PlaylistDetailsEdit) => void;
  onDelete: () => void;
}) {
  const source = { id: `spotify-import:${playlist.id}`, title: playlist.title, type: 'playlist' as const };
  const description = playlist.description || null;
  return (
    <>
      <DetailHeader
        info={{ title: playlist.title, subtitle: 'Saved in this browser', meta: `${playlist.tracks.length} songs`,
          description, thumbnail: playlist.tracks[0]?.thumbnail ?? null, artists: [], explicit: false, library: null }}
        canPlay={playlist.tracks.length > 0}
        onPlay={() => playList(playlist.tracks, 0, { source })}
        onShuffle={() => shuffleList(playlist.tracks, { source })}
        extra={<PlaylistActions title={playlist.title} description={description} onEdit={onEdit} onDelete={onDelete} savedInBrowser />}
      />
      <TrackList tracks={playlist.tracks} variant="playlist" source={source} />
    </>
  );
}

export default function SpotifyImportPage() {
  const [params, setParams] = useSearchParams();
  const extension = useExtension();
  const ytSignedIn = useSignedIn();
  const importToYouTubeMusic = useImportToYouTubeMusic();
  const spotifySignedIn = useSpotifySignedIn();
  const [link, setLink] = useState('');
  const [privacy, setPrivacy] = useState<PlaylistPrivacy>('PRIVATE');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [playlists, setPlaylists] = useState(readSpotifyImports);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const savingRef = useRef(false);
  const selectedId = params.get('saved');
  const selected = playlists.find((playlist) => playlist.id === selectedId);
  const capabilities = extension.state === 'present' ? extension.extension.info.capabilities : [];
  const publicImport = capabilities.includes('spotify.import');
  const capable = extension.state === 'present' && (publicImport || spotifySignedIn || hasSpotifyImportServer());

  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, []);

  async function load(event: FormEvent) {
    event.preventDefault();
    if (!capable || request.current || savingRef.current) return;
    const id = parseSpotifyPlaylistLink(link);
    if (!id) {
      setError('Enter a Spotify playlist link or URI.');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setPreview(null);
    setError('');
    setStatus('Reading Spotify playlist…');
    try {
      const result = await previewSpotifyImport(id, { publicImport, spotifySignedIn }, controller.signal, (done, total) => {
        setStatus(`Matching songs ${done} of ${total}…`);
      });
      if (!controller.signal.aborted) setPreview(result);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : 'Could not import this playlist.');
    } finally {
      if (request.current === controller) {
        controller.abort();
        request.current = null;
        setStatus('');
      }
    }
  }

  async function save() {
    if (!preview?.tracks.length || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError('');
    try {
      let fallback = '';
      if (ytSignedIn) {
        try {
          await importToYouTubeMusic.mutateAsync({ title: preview.title, videoIds: preview.tracks.map((track) => track.videoId), privacy });
          return;
        } catch {
          fallback = 'Could not create the YouTube Music playlist. Saved in this browser instead.';
        }
      }
      setPlaylists(saveSpotifyImport(preview));
      setStatus(fallback || 'Playlist saved in this browser.');
      setParams({ saved: preview.id });
    } catch {
      setError('Could not save the playlist in this browser.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const working = !!request.current;
  return (
    <>
      <PageHeader title="Import from Spotify" />
      <div className="mx-(--body-gutter) mt-5 mb-6 max-w-xl">
        {selectedId ? (
          <>
            <Link to="/spotify/import" className="type-body-emphasized text-key hover:underline" onClick={() => setStatus('')}>Back to import</Link>
            {status && <p className="mt-3 type-body text-secondary" role="status">{status}</p>}
            {!selected && <p className="mt-3 type-body">This playlist is unavailable in this browser.</p>}
          </>
        ) : (
          <>
            {extension.state === 'missing' ? <NeedsExtension what="importing Spotify playlists" /> : (
              <form className="flex flex-col items-start gap-3" onSubmit={(event) => void load(event)}>
                <label htmlFor="spotify-playlist-link" className="type-body-emphasized">Public Spotify playlist link</label>
                <input
                  id="spotify-playlist-link"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://open.spotify.com/playlist/…"
                  className="text-field w-full type-body-reduced"
                  value={link}
                  disabled={working || saving}
                  onChange={(event) => { setLink(event.target.value); setError(''); setPreview(null); }}
                />
                {extension.state === 'present' && !capable && (
                  <p className="type-body text-secondary">
                    {capabilities.includes('spotify')
                      ? <><Link className="text-key hover:underline" to="/spotify">Connect Spotify</Link> to import a playlist with this extension.</>
                      : 'Public playlist import is unavailable on this server.'}
                  </p>
                )}
                <button className={action} disabled={!capable || !link.trim() || working || saving}>Find Songs</button>
              </form>
            )}
            {status && <p className="mt-4 type-body text-secondary" role="status">{status}</p>}
            {error && <p className="mt-4 type-body text-key" role="alert">{error}</p>}
            {preview && (
              <section className="mt-5 rounded-[12px] bg-quinary p-4">
                <h2 className="type-title-2-emphasized">{preview.title}</h2>
                <p className="mt-2 type-body">{preview.tracks.length} matched on YouTube Music</p>
                {preview.mayBeTruncated && <p className="mt-2 type-body text-secondary">Spotify may only show the first 100 entries in its public preview.</p>}
                {preview.unmatched.length > 0 && (
                  <details className="mt-2 type-body text-secondary">
                    <summary>{preview.unmatched.length} {preview.unmatched.length === 1 ? 'song' : 'songs'} could not be matched</summary>
                    <ul className="mt-2 max-h-48 space-y-1 overflow-auto">
                      {preview.unmatched.map((track, index) => <li key={`${track.id}:${index}`}>{[track.title, track.artist].filter(Boolean).join(' · ')}</li>)}
                    </ul>
                  </details>
                )}
                {ytSignedIn && preview.tracks.length > 0 && (
                  <label className="mt-4 flex items-center gap-3 type-body">
                    Visibility <Select label="Playlist visibility" value={privacy} options={privacyOptions} onChange={setPrivacy} />
                  </label>
                )}
                {preview.tracks.length > 0 && (
                  <button className={`mt-4 ${action}`} disabled={saving} onClick={() => void save()}>
                    {saving ? 'Saving…' : ytSignedIn ? 'Save to YouTube Music' : 'Save in This Browser'}
                  </button>
                )}
              </section>
            )}
            {playlists.length > 0 && (
              <section className="mt-6">
                <h2 className="type-title-2-emphasized">Saved in this browser</h2>
                <ul className="mt-2 space-y-2">
                  {playlists.map((playlist) => (
                    <li key={playlist.id}>
                      <Link className="type-body text-key hover:underline" to={`?saved=${playlist.id}`} onClick={() => setStatus('')}>{playlist.title}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      {selected && (
        <SavedPlaylist
          key={selected.id}
          playlist={selected}
          onEdit={(edit) => setPlaylists(updateSpotifyImport(selected.id, edit))}
          onDelete={() => {
            setPlaylists(deleteSpotifyImport(selected.id));
            setStatus('Playlist deleted.');
            setParams({}, { replace: true });
          }}
        />
      )}
    </>
  );
}
