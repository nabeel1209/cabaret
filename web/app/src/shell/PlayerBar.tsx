import { useState } from 'react';
import { useMenuTrigger } from '@/components/Menu';
import {
  BackwardIcon,
  ForwardIcon,
  LyricsActiveIcon,
  LyricsIcon,
  PauseIcon,
  PlayIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  UpNextIcon,
} from '@/components/icons/Transport';
import { FavoriteButton } from '@/components/music/FavoriteButton';
import { TrackMenu } from '@/components/music/TrackMenu';
import { usePlayer } from '@/state/player';
import { useParty } from '@/party/listenTogether';
import { useUi } from '@/state/ui';
import { Lcd } from './Lcd';
import { usePlaybackControls } from './usePlaybackControls';
import { fadeForVolume, VolumeControl } from './VolumeControl';

const control = 'grid place-items-center disabled:opacity-40';
// Shuffle and repeat: secondary, and the key colour when on, as Apple's toggles.
const toggle = `${control} size-6 rounded-[6px] text-secondary aria-pressed:text-key`;
const transport = `${control} size-6 rounded-[6px] text-primary`;
const action = 'grid h-7 w-6 place-items-center rounded-[4px] text-primary aria-pressed:text-key max-sm:min-h-11 max-sm:w-9';
// The actions the volume level slides in over: they fade out while it's open.
const fading = `${action} ${fadeForVolume}`;

/** The floating glass player pill (report §1). */
export function PlayerBar() {
  const sidePanel = useUi((s) => s.sidePanel);
  const songRequests = useParty((s) => s.you?.isHost ? s.songRequests.length : 0);
  const toggleSidePanel = useUi((s) => s.toggleSidePanel);
  const videoId = usePlayer((s) => s.nowPlaying?.videoId ?? null);
  // The queue's entry for what's playing: the track menu needs the full track.
  const track = usePlayer((s) => {
    const entry = s.queue[s.index]?.track;
    return entry && entry.videoId === s.nowPlaying?.videoId ? entry : null;
  });
  const { playing, canPlayPause, canPrevious, canNext, message } = usePlaybackControls();
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const { togglePlay, next, previous, toggleShuffle, cycleRepeat } = usePlayer.getState();
  const [volumeOpen, setVolumeOpen] = useState(false);
  const menu = useMenuTrigger();

  return (
    // On wide screens the pill makes room beside the panel; at smaller desktop widths the panel stops above it.
    <div
      className="pointer-events-none absolute right-0 bottom-(--player-bottom-offset) left-(--web-navigation-width) z-[calc(var(--z-web-chrome)-1)] flex justify-center px-(--body-gutter) transition-[left,padding-inline-end] duration-(--duration-panel) ease-panel min-[1180px]:data-[panel-open=true]:pe-[calc(var(--side-panel-width)+var(--shell-inset))] max-md:inset-x-0 max-sm:data-[has-track=false]:hidden"
      data-panel-open={sidePanel !== null}
      data-has-track={!!videoId}
    >
      <div
        className="glass-pill group/pill pointer-events-auto relative grid h-(--player-pill-height) w-full max-w-[800px] grid-cols-[minmax(144px,174px)_minmax(100px,1fr)_auto] items-center rounded-pill px-3 max-sm:grid-cols-[44px_minmax(0,1fr)_auto] max-sm:px-2"
        role="region"
        aria-label="Player"
      >
        <div className="flex items-center justify-between sm:pr-1">
          <button className={`${toggle} max-sm:hidden`} aria-label="Shuffle" aria-pressed={shuffle} onClick={toggleShuffle}>
            <ShuffleIcon size={22} />
          </button>
          <div className="flex items-center gap-1">
            <button className={`${transport} max-sm:hidden`} disabled={!canPrevious} aria-label="Previous" onClick={previous}>
              <BackwardIcon size={22} />
            </button>
            <button className={`${control} size-8 rounded-full bg-(--control-active) text-key max-sm:size-11`} disabled={!canPlayPause} aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
              {playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
            </button>
            <button className={`${transport} max-sm:hidden`} disabled={!canNext} aria-label="Next" onClick={next}>
              <ForwardIcon size={22} />
            </button>
          </div>
          <button
            className={`${toggle} max-sm:hidden`}
            aria-label={repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat'}
            aria-pressed={repeat !== 'off'}
            onClick={cycleRepeat}
          >
            {repeat === 'one' ? <RepeatOneIcon size={22} /> : <RepeatIcon size={22} />}
          </button>
        </div>

        <div className="h-full min-w-0 px-2 max-sm:px-1" onContextMenu={track ? menu.onContextMenu : undefined}>
          <Lcd message={message} />
        </div>

        <div
          className="group/actions relative flex items-center justify-end gap-1.5 max-sm:gap-1 min-[1280px]:gap-[9px]"
          data-volume-open={volumeOpen || undefined}
          onPointerLeave={() => setVolumeOpen(false)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setVolumeOpen(false);
          }}
        >
          <FavoriteButton videoId={videoId} className={`${fading} max-sm:hidden`} />
          {track && <TrackMenu track={track} menu={menu} className={`${fading} max-sm:hidden`} placement="above-end" />}
          {/* Always here: the panel itself says whether this track has lyrics, and from where. */}
          <button className={fading} aria-label="Lyrics" aria-pressed={sidePanel === 'lyrics'} onClick={() => toggleSidePanel('lyrics')}>
            {sidePanel === 'lyrics' ? <LyricsActiveIcon size={18} /> : <LyricsIcon size={18} />}
          </button>
          <button
            className={`${fading} relative`}
            aria-label={songRequests ? `Up Next, ${songRequests} pending song ${songRequests === 1 ? 'request' : 'requests'}` : 'Up Next'}
            aria-pressed={sidePanel === 'up-next'}
            onClick={() => toggleSidePanel('up-next')}
          >
            <UpNextIcon size={18} />
            {songRequests > 0 && <span className="absolute top-1 right-0.5 size-1.5 rounded-full bg-key" aria-hidden="true" />}
          </button>
          <VolumeControl open={volumeOpen} onOpen={() => setVolumeOpen(true)} className={`${action} max-sm:hidden`} />
        </div>
      </div>
    </div>
  );
}
