import { ChevronLeft, ChevronRight, ListEnd, ListPlus, ListStart, Music2, MoreHorizontal, Share2, Star } from 'lucide-react';
import { useState } from 'react';
import { Menu, MenuHeader, MenuItem, MenuSeparator, useMenuTrigger, type MenuPlacement } from '@/components/Menu';
import {
  useAddToPlaylist,
  useLikeStatus,
  usePlaylistOptions,
  useSetLiked,
  useSignedIn,
} from '@/data/music/queries';
import type { Track } from '@/data/music/types';
import { canRequestSongs, controlsLocked, party, useParty } from '@/party/listenTogether';
import { toPartyTrack } from '@/party/partySync';
import { ShareChoices } from './ShareMenu';
import { usePlayer } from '@/state/player';

function PlaylistChoices({ videoId, onDone, onBack }: { videoId: string; onDone: () => void; onBack: () => void }) {
  const options = usePlaylistOptions(videoId, true);
  const add = useAddToPlaylist();
  return (
    <>
      <MenuItem icon={<ChevronLeft size={14} />} onSelect={onBack}>
        Back
      </MenuItem>
      <MenuSeparator />
      <MenuHeader>Add to Playlist</MenuHeader>
      {options.isPending && (
        <MenuItem disabled onSelect={() => {}}>
          Loading…
        </MenuItem>
      )}
      {options.isError && (
        <MenuItem disabled onSelect={() => {}}>
          Couldn’t load your playlists
        </MenuItem>
      )}
      {options.data?.length === 0 && (
        <MenuItem disabled onSelect={() => {}}>
          No playlists yet
        </MenuItem>
      )}
      {options.data?.map((option) => (
        <MenuItem
          key={option.playlistId}
          onSelect={() => {
            add.mutate({ playlistId: option.playlistId, videoId });
            onDone();
          }}
        >
          {option.title}
        </MenuItem>
      ))}
    </>
  );
}

/** Favorite and Add to Playlist: the account's actions, signed in only. */
function AccountItems({ track, onClose, onPlaylists }: { track: Track; onClose: () => void; onPlaylists: () => void }) {
  const status = useLikeStatus(track.videoId);
  const setLiked = useSetLiked();
  const liked = status.data === 'LIKE';
  return (
    <>
      <MenuSeparator />
      <MenuItem
        icon={<Star size={15} fill={liked ? 'currentColor' : 'none'} />}
        disabled={status.isPending}
        onSelect={() => {
          setLiked.mutate({ videoId: track.videoId, liked: !liked });
          onClose();
        }}
      >
        {liked ? 'Unfavorite' : 'Favorite'}
      </MenuItem>
      <MenuItem icon={<ListPlus size={15} />} trailing={<ChevronRight size={14} />} onSelect={onPlaylists}>
        Add to Playlist
      </MenuItem>
    </>
  );
}

function TrackMenuItems({ track, onClose }: { track: Track; onClose: () => void }) {
  const [view, setView] = useState<'main' | 'playlists' | 'share'>('main');
  const signedIn = useSignedIn();
  const locked = useParty(controlsLocked);
  if (view === 'playlists') {
    return <PlaylistChoices videoId={track.videoId} onDone={onClose} onBack={() => setView('main')} />;
  }
  if (view === 'share') return <ShareChoices target={{ kind: track.isVideo ? 'video' : 'song', id: track.videoId, title: track.title }} onBack={() => setView('main')} />;
  const { playNext, addToQueue } = usePlayer.getState();
  return (
    <>
      {locked ? <RequestSongItem track={track} /> : (
        <>
          <MenuItem icon={<ListStart size={15} />} onSelect={() => (onClose(), playNext([track]))}>
            Play Next
          </MenuItem>
          <MenuItem icon={<ListEnd size={15} />} onSelect={() => (onClose(), addToQueue([track]))}>
            Add to Queue
          </MenuItem>
        </>
      )}
      {!track.unavailable && <MenuItem icon={<Share2 size={15} />} trailing={<ChevronRight size={14} />} onSelect={() => setView('share')}>Share</MenuItem>}
      {signedIn && <AccountItems track={track} onClose={onClose} onPlaylists={() => setView('playlists')} />}
    </>
  );
}

function RequestSongItem({ track }: { track: Track }) {
  const canRequest = useParty(canRequestSongs);
  const live = useParty((s) => s.connection === 'live');
  const requested = useParty((s) => s.songRequests.some((request) =>
    request.requestedBy.memberId === s.you?.memberId && request.track.videoId === track.videoId));
  const error = useParty((s) => s.error);
  const [sent, setSent] = useState(false);
  if (!canRequest || track.unavailable || !track.videoId) return null;
  return (
    <>
      <MenuItem icon={<Music2 size={15} />} disabled={!live || requested} onSelect={() => {
        setSent(true);
        party.requestSong(toPartyTrack(track, 'user'));
      }}>
        {requested ? 'Request sent' : 'Request Song'}
      </MenuItem>
      {sent && requested && <span className="sr-only" role="status">Song request sent to the host.</span>}
      {sent && !requested && error && <p className="px-2 py-1 type-callout text-red" role="alert">{error}</p>}
    </>
  );
}

/**
 * The ⋯ button at the end of a track row (report §14): Play Next and Add to
 * Queue for everyone; Favorite and Add to Playlist signed in.
 */
export function TrackMenu({
  track,
  menu,
  className,
  placement,
}: {
  track: Track;
  menu: ReturnType<typeof useMenuTrigger>;
  className?: string;
  /** Where the menu opens from the button; the player's sit at the bottom of the window. */
  placement?: MenuPlacement;
}) {
  const { origin, close, trigger } = menu;
  const open = origin !== null;
  return (
    <>
      <button
        className={className}
        aria-label={`More options for ${track.title}`}
        data-open={open || undefined}
        {...trigger}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        <MoreHorizontal size={18} strokeWidth={2} />
      </button>
      {origin && (
        <Menu {...origin} placement={placement} onClose={close} label={track.title}>
          <TrackMenuItems track={track} onClose={close} />
        </Menu>
      )}
    </>
  );
}
