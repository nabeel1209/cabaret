import { Infinity as InfinityIcon, MoreHorizontal, X } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Menu, MenuHeader, MenuItem, MenuSeparator, useMenuTrigger } from '@/components/Menu';
import { Tooltip } from '@/components/Tooltip';
import { Artwork } from '@/components/music/Artwork';
import { formatDuration } from '@/components/music/links';
import { PartyAvatar } from '@/party/PartyAvatar';
import { party, useParty } from '@/party/listenTogether';
import { autoplaySectionStart, upcomingUserQueueIndices, type QueueEntry } from '@/playback/queue/timeline';
import { CROSSFADE_CHOICES, usePlayer } from '@/state/player';
import { QueueParty } from './QueueParty';

// The panel's square buttons: AutoPlay (the key colour when on) and the options menu.
const square = 'grid size-7 place-items-center rounded-[6px] text-secondary hover:bg-quinary aria-pressed:text-key';
const list = 'flex flex-col';

/** A track row with artwork, title, and a line where a drag would drop. */
function Row({
  entry,
  at,
  onDragStart,
  onDropAt,
  dragging,
}: {
  entry: QueueEntry;
  at: number;
  onDragStart: (at: number) => void;
  onDropAt: (at: number) => void;
  dragging: boolean;
}) {
  const { jumpTo, removeAt, playNext } = usePlayer.getState();
  const { origin, close, trigger, onContextMenu } = useMenuTrigger();
  const [over, setOver] = useState(false);
  const { track } = entry;
  const contributor = entry.partyTrack?.addedBy;
  const contributorLabel = contributor ? `Added by ${contributor.displayName || 'Someone'}` : null;

  return (
    <li
      className="group/row relative grid h-(--track-row-height) grid-cols-[var(--track-art-size)_minmax(0,1fr)_36px] items-center gap-x-2 rounded-row px-2 hover:bg-quinary data-dragging:opacity-40 data-over:before:absolute data-over:before:inset-x-2 data-over:before:-top-px data-over:before:border-t-2 data-over:before:border-t-key"
      data-over={over || undefined}
      data-dragging={dragging || undefined}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        onDragStart(at);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDropAt(at);
      }}
      onDoubleClick={() => jumpTo(at)}
      onContextMenu={onContextMenu}
    >
      <div className="relative size-(--track-art-size)">
        <Artwork src={track.thumbnail} displayWidth={36} radius="var(--radius-artwork-small)" />
        {/* The ✕ over the artwork's top-left, on hover. */}
        <button
          className="absolute -top-1.5 -left-1.5 hidden size-[22px] place-items-center rounded-full bg-thick-material text-primary shadow-[0_1px_3px_#0004] [backdrop-filter:blur(10px)] group-hover/row:grid"
          aria-label={`Remove ${track.title}`}
          onClick={() => removeAt(at)}
        >
          <X size={12} strokeWidth={3} />
        </button>
      </div>
      <button
        className="flex min-w-0 flex-col text-start"
        onClick={() => jumpTo(at)}
        aria-label={contributorLabel ? `Play ${track.title}. ${contributorLabel}` : `Play ${track.title}`}
      >
        <span className="truncate type-body-reduced text-primary">{track.title}</span>
        <span className="flex w-full items-center gap-1.5 type-body text-secondary">
          {contributor && (
            <span className="flex shrink-0" data-tooltip={contributorLabel ?? undefined}>
              <PartyAvatar name={contributor.displayName} url={contributor.avatarUrl} size={16} />
            </span>
          )}
          <span className="truncate">{track.artists.map((a) => a.name).join(', ')}</span>
        </span>
      </button>
      <div className="relative grid items-center justify-items-end">
        <span className="type-body tabular-nums text-secondary group-hover/row:invisible group-has-[[data-open]]/row:invisible">{formatDuration(track.durationSec)}</span>
        <button
          className="absolute inset-y-0 right-0 my-auto grid size-7 place-items-center rounded-full text-key opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 data-open:opacity-100"
          aria-label={`More options for ${track.title}`}
          data-open={origin !== null || undefined}
          {...trigger}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          <MoreHorizontal size={16} />
        </button>
      </div>
      {origin && (
        <Menu {...origin} onClose={close} label={track.title}>
          {contributorLabel && <MenuHeader>{contributorLabel}</MenuHeader>}
          <MenuItem onSelect={() => (close(), jumpTo(at))}>Play Now</MenuItem>
          <MenuItem
            onSelect={() => {
              close();
              if (useParty.getState().code) {
                const { index, move } = usePlayer.getState();
                move(at, index + 1);
                return;
              }
              removeAt(at);
              playNext([track], entry.source);
            }}
          >
            Play Next
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onSelect={() => (close(), removeAt(at))}>
            Remove from Up Next
          </MenuItem>
        </Menu>
      )}
    </li>
  );
}

/** Apple's Up Next (report §7), over the three-tier queue: what's next, then AutoPlay's section. */
export function UpNext({ closeButton }: { closeButton?: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const localAutoplay = usePlayer((s) => s.autoplay);
  // In a party AutoPlay is the party's setting (Autoplay.autoplayEnabledFor).
  const inParty = useParty((s) => !!s.code);
  const partyAutoplay = useParty((s) => s.playback.autoplayEnabled);
  const autoplay = inParty ? partyAutoplay : localAutoplay;
  const repeat = usePlayer((s) => s.repeat);
  const crossfadeSec = usePlayer((s) => s.crossfadeSec);
  const automix = usePlayer((s) => s.automix);
  const { clearUpNext, setAutoplay, setCrossfade, setAutomix, move } = usePlayer.getState();
  const { origin, close, trigger } = useMenuTrigger();
  const [dragFrom, setDragFrom] = useState<number | null>(null);

  const tiers = queue.map((e) => e.tier);
  const autoplayAt = autoplaySectionStart(tiers, index);
  const canClear = upcomingUserQueueIndices(tiers, index).length > 0;
  const upcoming = queue.map((entry, at) => ({ entry, at })).filter(({ at }) => at > index);
  const beforeAutoplay = upcoming.filter(({ at }) => at < autoplayAt);
  const afterAutoplay = upcoming.filter(({ at }) => at >= autoplayAt);
  const playingFrom = inParty ? null : queue[index]?.source?.title;

  const rows = (items: typeof upcoming) =>
    items.map(({ entry, at }) => (
      <Row
        key={entry.entryId}
        entry={entry}
        at={at}
        dragging={dragFrom === at}
        onDragStart={setDragFrom}
        onDropAt={(to) => {
          if (dragFrom !== null) move(dragFrom, to);
          setDragFrom(null);
        }}
      />
    ));

  return (
    <div ref={panel} className="flex min-h-0 flex-1 flex-col">
      <Tooltip scope={panel} placement="above" />
      <div className="flex items-center gap-1.5 px-(--panel-padding) pt-5 pb-2">
        <h3 className="flex-1 type-large-title-emphasized">Up Next</h3>
        {canClear && (
          <button className="mr-1 type-title-3 text-key" onClick={clearUpNext}>
            Clear
          </button>
        )}
        <button
          className={square}
          aria-label="AutoPlay"
          title="AutoPlay: keep playing similar music when the queue ends"
          aria-pressed={autoplay}
          onClick={() => (inParty ? party.setAutoplay(!autoplay) : setAutoplay(!autoplay))}
        >
          <InfinityIcon size={16} strokeWidth={2.4} />
        </button>
        <button className={square} aria-label="Playback options" {...trigger}>
          <MoreHorizontal size={16} />
        </button>
        {closeButton}
        {origin && (
          <Menu {...origin} onClose={close} label="Playback options">
            <MenuHeader>Crossfade</MenuHeader>
            {CROSSFADE_CHOICES.map((seconds) => (
              <MenuItem key={seconds} checked={!automix && crossfadeSec === seconds} onSelect={() => (close(), setCrossfade(seconds))}>
                {seconds === 0 ? 'Off' : `${seconds} seconds`}
              </MenuItem>
            ))}
            <MenuItem checked={automix} onSelect={() => (close(), setAutomix(true))}>
              Automix
            </MenuItem>
          </Menu>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-12 [scrollbar-width:thin]">
        <QueueParty />
        {playingFrom && <p className="shrink-0 truncate px-(--panel-padding) pb-2 type-body-reduced text-secondary">Playing from {playingFrom}</p>}

        {upcoming.length === 0 ? (
          <div className="flex min-h-24 flex-1 flex-col items-center justify-center gap-2 px-(--panel-padding) text-center type-callout text-secondary">
            <p className="type-callout-emphasized">Nothing in Up Next</p>
            <p>
              {autoplay && repeat === 'off' && index >= 0
                ? 'AutoPlay is finding similar music.'
                : 'Songs you play next appear here.'}
            </p>
          </div>
        ) : (
          <div className="px-2">
            <ol className={list}>{rows(beforeAutoplay)}</ol>
            {afterAutoplay.length > 0 && (
              <>
                <h4 className="mx-2.5 mt-[18px] mb-0.5 flex items-center gap-1.5 type-callout-emphasized">
                  <InfinityIcon size={14} strokeWidth={2.4} /> AutoPlay
                </h4>
                <p className="mx-2.5 mb-2 type-callout text-secondary">Similar music, from YouTube Music’s radio.</p>
                <ol className={list}>{rows(afterAutoplay)}</ol>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
