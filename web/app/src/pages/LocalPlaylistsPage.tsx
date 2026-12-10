import { decodeMoodPlaylist, moodPlaylistPath, type MoodPlaylistImport, type MoodPlaylistTrack } from '@bitchord/shared/mood-playlist';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Plug } from 'lucide-react';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { PageBack } from '@/components/PageBack';
import { DetailHeader } from '@/components/music/DetailHeader';
import { SquareLockup } from '@/components/music/Lockups';
import { PlaylistActions } from '@/components/music/PlaylistActions';
import { playList, shuffleList } from '@/components/music/play';
import { EmptyState, NeedsExtension } from '@/components/music/States';
import { TrackList } from '@/components/music/TrackList';
import { createPlaylist } from '@/data/music/api';
import {
  localPlaylistsKey, moodPlaylistPastePath, parseMoodPlaylistLink, readLocalPlaylists, resolvePlaylist, writeLocalPlaylists, type LocalPlaylist,
} from '@/data/music/localPlaylists';
import { useSignedIn } from '@/data/music/queries';
import { useExtension } from '@/extension/useExtension';
import { detailFooter, seeAllGrid } from './pageStyles';

const playlistLink = (id: string) => `${moodPlaylistPath}?saved=${encodeURIComponent(id)}`;
const songCount = (count: number) => `${count} ${count === 1 ? 'song' : 'songs'}`;
const artworkOf = (playlist: LocalPlaylist) => playlist.tracks.find((track) => track.thumbnail)?.thumbnail ?? null;

function PlaylistSaveActions({ playlist, onSaveLocal }: { playlist: LocalPlaylist; onSaveLocal?: () => void }) {
  const signedIn = useSignedIn();
  const queryClient = useQueryClient();
  const [showSignIn, setShowSignIn] = useState(false);
  const copy = useMutation({
    mutationFn: () => createPlaylist(playlist.title, playlist.tracks.map((track) => track.videoId), playlist.description),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['music', 'library'] });
    },
  });

  return (
    <>
      {copy.data ? (
        <a className="secondary-action" href={`https://music.youtube.com/playlist?list=${encodeURIComponent(copy.data.replace(/^VL/, ''))}`} target="_blank" rel="noreferrer">
          Open in YouTube Music
        </a>
      ) : (
        <button className="secondary-action" disabled={copy.isPending || !playlist.tracks.length} onClick={() => {
          if (signedIn) copy.mutate();
          else setShowSignIn(true);
        }}>
          {copy.isPending ? 'Saving to YouTube Music…' : 'Save to YouTube Music'}
        </button>
      )}
      {onSaveLocal && <button className="secondary-action" disabled={copy.isPending} onClick={onSaveLocal}>Save in This Browser</button>}
      {showSignIn && !signedIn && <p role="status" className="basis-full type-callout text-secondary">Connect YouTube Music from the Cabaret sidebar to save a private copy.</p>}
      {copy.isError && <p role="alert" className="basis-full type-callout text-key">Couldn’t save to YouTube Music. Check your connection and try again.</p>}
    </>
  );
}

function PlaylistDetail({ playlist, subtitle, actions, notices }: {
  playlist: LocalPlaylist;
  subtitle: string;
  actions: ReactNode;
  notices?: ReactNode;
}) {
  const source = { id: `local-playlist:${playlist.id}`, title: playlist.title, type: 'playlist' as const };
  const meta = songCount(playlist.tracks.length);
  return (
    <>
      <DetailHeader
        info={{ title: playlist.title, description: playlist.description, subtitle, meta, thumbnail: artworkOf(playlist),
          artists: [], explicit: false, library: null }}
        canPlay={playlist.tracks.length > 0}
        onPlay={() => playList(playlist.tracks, 0, { source })}
        onShuffle={() => shuffleList(playlist.tracks, { source })}
        extra={actions}
      />
      {notices}
      <TrackList tracks={playlist.tracks} variant="playlist" source={source} />
      <footer className={detailFooter}><p>{meta}</p></footer>
    </>
  );
}

function UnmatchedSongs({ songs }: { songs?: MoodPlaylistTrack[] }) {
  if (!songs?.length) return null;
  return (
    <details className="type-body text-secondary">
      <summary>{songCount(songs.length)} could not be matched</summary>
      <ul className="mt-2 space-y-1">
        {songs.map(({ title, artist }, index) => <li key={index}>{title} · {artist}</li>)}
      </ul>
    </details>
  );
}

function ImportPreview({ playlist, onSave }: { playlist: MoodPlaylistImport; onSave: (value: LocalPlaylist) => void }) {
  const extension = useExtension();
  const ready = extension.state === 'present' && extension.extension.info.capabilities.includes('yt');
  const [saveError, setSaveError] = useState(false);
  const [checked, setChecked] = useState(0);
  const lookup = useQuery({
    queryKey: ['local-playlist-import', playlist],
    queryFn: async ({ signal }) => {
      setChecked(0);
      let searching = true;
      try {
        return await resolvePlaylist(playlist, signal, (done) => {
          if (searching) setChecked(done);
        });
      } finally {
        searching = false;
      }
    },
    enabled: false,
    retry: false,
  });
  const { tracks, unmatched } = lookup.data ?? {};

  if (tracks?.length) {
    const matched = { id: playlist.id, title: playlist.title, description: playlist.mood, tracks };
    return (
      <PlaylistDetail
        playlist={matched}
        subtitle="Import Preview"
        actions={
          <PlaylistSaveActions playlist={matched} onSaveLocal={() => {
            try {
              onSave(matched);
            } catch {
              setSaveError(true);
            }
          }} />
        }
        notices={
          <>
            <p role="status" className="sr-only">{songCount(tracks.length)} matched</p>
            {!!unmatched?.length || saveError ? (
              <div className="mx-(--body-gutter) mb-4 space-y-2 px-(--panel-padding)">
                <UnmatchedSongs songs={unmatched} />
                {saveError && <p role="alert" className="type-body text-key">Couldn’t save the playlist in this browser.</p>}
              </div>
            ) : null}
          </>
        }
      />
    );
  }

  return (
    <>
      <PageHeader title={playlist.title} />
      {(extension.state === 'missing' || (extension.state === 'present' && !ready)) && <NeedsExtension what="songs for this playlist" />}
      <div className="mx-(--body-gutter) my-5 flex max-w-xl flex-col items-start gap-3">
        <p className="type-body text-secondary">{playlist.mood} · {songCount(playlist.tracks.length)} requested</p>
        {extension.state === 'checking' && <p role="status" className="type-body">Checking for the Cabaret extension…</p>}
        {ready && (
          <button className="primary-action" disabled={lookup.isFetching} onClick={() => void lookup.refetch()}>
            {lookup.isFetching ? 'Finding Songs…' : lookup.isError || tracks ? 'Try Again' : 'Find Songs'}
          </button>
        )}
        {lookup.isFetching && (
          <div className="w-full max-w-xs space-y-1.5">
            <p role="status" className="type-callout text-secondary">Checked {checked} of {songCount(playlist.tracks.length)}</p>
            <progress aria-label="Song search progress" className="block h-1.5 w-full accent-key" value={checked} max={playlist.tracks.length} />
          </div>
        )}
        {lookup.isError && <p role="alert" className="type-body text-key">Couldn’t search YouTube Music. Try again.</p>}
        {tracks && !lookup.isError && <UnmatchedSongs songs={unmatched} />}
      </div>
    </>
  );
}

function PastePlaylistLink() {
  const navigate = useNavigate();
  const [link, setLink] = useState('');
  const [invalid, setInvalid] = useState(false);

  function openPlaylist(event: FormEvent) {
    event.preventDefault();
    const target = parseMoodPlaylistLink(link);
    if (!target) {
      setInvalid(true);
      return;
    }
    void navigate(target);
  }

  return (
    <>
      <PageHeader title="Import from MCP" />
      <form className="mx-(--body-gutter) my-5 flex max-w-xl flex-col items-start gap-3" onSubmit={openPlaylist}>
        <label htmlFor="mcp-playlist-link" className="type-body-emphasized">MCP playlist link</label>
        <input
          id="mcp-playlist-link"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder={`${window.location.origin}${moodPlaylistPath}#…`}
          className="text-field w-full type-body-reduced"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? 'mcp-link-error' : undefined}
          value={link}
          onChange={(event) => { setLink(event.target.value); setInvalid(false); }}
        />
        {invalid && <p id="mcp-link-error" className="type-body text-key" role="alert">Paste the playlist link returned by Cabaret MCP.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button className="primary-action" disabled={!link.trim()}>Open Playlist</button>
          <Link to="/settings/mcp" className="type-body text-key hover:underline">Set up Playlist MCP</Link>
        </div>
      </form>
    </>
  );
}

export default function LocalPlaylistsPage() {
  const [playlists, setPlaylists] = useState(readLocalPlaylists);
  const { hash, search } = useLocation();
  const navigate = useNavigate();
  const imported = hash ? decodeMoodPlaylist(hash.slice(1)) : null;
  const params = new URLSearchParams(search);
  const selectedId = imported?.id ?? params.get('saved');
  const selected = playlists.find((playlist) => playlist.id === selectedId);
  const back = <PageBack target={{ to: moodPlaylistPath, label: 'Local Playlists' }} />;

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === localPlaylistsKey || event.key === null) setPlaylists(readLocalPlaylists());
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  if (selected) {
    return (
      <>
        {back}
        <PlaylistDetail
          playlist={selected}
          subtitle="Saved in this browser"
          actions={
            <>
              <PlaylistActions
                title={selected.title}
                description={selected.description}
                savedInBrowser
                onEdit={(edit) => setPlaylists(writeLocalPlaylists(readLocalPlaylists().map((item) =>
                  item.id === selected.id ? { ...item, ...edit } : item)))}
                onDelete={() => setPlaylists(writeLocalPlaylists(readLocalPlaylists().filter((item) => item.id !== selected.id)))}
                onDeleted={() => void navigate(moodPlaylistPath, { replace: true })}
              />
              <PlaylistSaveActions key={selected.id} playlist={selected} />
            </>
          }
        />
      </>
    );
  }

  if (imported) {
    return (
      <>
        {back}
        <ImportPreview key={hash} playlist={imported} onSave={(playlist) => {
          setPlaylists(writeLocalPlaylists([playlist, ...readLocalPlaylists().filter((item) => item.id !== playlist.id)]));
          void navigate(playlistLink(playlist.id), { replace: true });
        }} />
      </>
    );
  }

  if (params.has('import')) return <>{back}<PastePlaylistLink /></>;

  return (
    <>
      <PageHeader title="Local Playlists" action={
        <div className="flex flex-wrap gap-2">
          <Link to={moodPlaylistPastePath} className="secondary-action"><Link2 size={16} aria-hidden="true" /> Import from MCP</Link>
          <Link to="/settings/mcp" className="secondary-action"><Plug size={16} aria-hidden="true" /> Set up Playlist MCP</Link>
        </div>
      } />
      {hash && <p role="alert" className="mx-(--body-gutter) mt-4 type-body text-key">This playlist import link is invalid.</p>}
      {selectedId && <p className="mx-(--body-gutter) mt-4 type-body">This playlist is unavailable in this browser.</p>}
      {playlists.length ? (
        <ul className={seeAllGrid}>
          {playlists.map((playlist) => (
            <li key={playlist.id}>
              <SquareLockup href={playlistLink(playlist.id)} item={{
                kind: 'playlist', id: playlist.id, title: playlist.title, subtitle: songCount(playlist.tracks.length),
                thumbnail: artworkOf(playlist), artists: [], album: null, wide: false, durationSec: null, explicit: false,
              }} />
            </li>
          ))}
        </ul>
      ) : <EmptyState title="No local playlists yet" detail="Open a Cabaret playlist link from your assistant to import songs." />}
    </>
  );
}
