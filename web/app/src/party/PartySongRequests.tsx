import { Check, X } from 'lucide-react';
import { useId } from 'react';
import { settingsUi } from '@/pages/settingsStyles';
import { canRequestSongs, party, useParty } from './listenTogether';

export function PartySongRequests({ sidebar = false }: { sidebar?: boolean }) {
  const headingId = useId();
  const supported = useParty((s) => s.supportsSongRequests);
  const hostOnly = useParty((s) => s.hostOnlyControl);
  const you = useParty((s) => s.you);
  const live = useParty((s) => s.connection === 'live');
  const requests = useParty((s) => s.songRequests);
  const result = useParty((s) => s.songRequestResult);
  const canRequest = useParty(canRequestSongs);
  if (!supported || !you) return null;

  const visible = you.isHost ? requests : requests.filter((request) => request.requestedBy.memberId === you.memberId);
  if (!hostOnly && !visible.length && !result) return null;

  const Heading = sidebar ? 'h5' : 'h2';
  const detail = sidebar ? 'type-callout text-secondary' : settingsUi.footer;
  const row = sidebar ? 'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-1.5 type-body-reduced' : `${settingsUi.row} flex-wrap gap-2`;
  const approveClass = sidebar ? 'compact-action grid size-(--compact-control-height) place-items-center rounded-full px-0' : 'compact-action';
  const dismissClass = sidebar ? 'grid size-(--compact-control-height) place-items-center rounded-full text-secondary hover:bg-quaternary hover:text-primary disabled:opacity-40' : 'compact-action';

  return (
    <section aria-labelledby={headingId} className={sidebar ? 'min-w-0 border-t border-search-border pt-2' : 'mt-4'}>
      <Heading id={headingId} className={sidebar ? 'm-0 mb-1 type-callout-emphasized text-secondary' : settingsUi.sectionHeader}>
        {you.isHost ? 'Song Requests' : 'Your Song Requests'}
      </Heading>
      {result && <p className={`${detail} mb-2`} role="status">
        {result.title ? `“${result.title}”` : 'Your request'} {result.approved ? 'was added to Up Next.' : 'was dismissed by the host.'}
      </p>}
      {visible.length > 0 ? (
        <ul className={sidebar ? 'divide-y divide-search-border' : settingsUi.group}>
          {visible.map(({ id, track, requestedBy }) => {
            const title = track.title || track.videoId;
            const name = requestedBy.displayName || 'a guest';
            const metadata = sidebar && you.isHost
              ? [`From ${name}`, track.artist]
              : [track.artist, you.isHost ? `Requested by ${name}` : !sidebar && 'Pending'];
            const subtitle = metadata.filter(Boolean).join(' · ');

            return (
              <li key={id} className={row}>
                <span className={`${settingsUi.rowText} min-w-0 flex-1 basis-28`}>
                  <span className={sidebar ? 'truncate type-body-emphasized' : 'truncate'} title={title}>{title}</span>
                  {subtitle && <span className={`${settingsUi.rowDetail} truncate`} title={subtitle}>{subtitle}</span>}
                </span>
                {you.isHost ? (
                  <span className="flex shrink-0 gap-1">
                    <button type="button" className={approveClass} disabled={!live} onClick={() => party.reviewSongRequest(id, true)} aria-label={`Approve ${title}`} data-tooltip={sidebar ? 'Approve request' : undefined}>
                      {sidebar ? <Check size={16} aria-hidden="true" /> : 'Approve'}
                    </button>
                    <button type="button" className={dismissClass} disabled={!live} onClick={() => party.reviewSongRequest(id, false)} aria-label={`Dismiss ${title}`} data-tooltip={sidebar ? 'Dismiss request' : undefined}>
                      {sidebar ? <X size={16} aria-hidden="true" /> : 'Dismiss'}
                    </button>
                  </span>
                ) : sidebar && (
                  <span className="type-callout text-secondary">Pending</span>
                )}
              </li>
            );
          })}
        </ul>
      ) : you.isHost ? (
        <p className={detail}>No pending requests.</p>
      ) : canRequest ? (
        <p className={detail}>Choose Request Song from a song’s options menu.</p>
      ) : null}
    </section>
  );
}
