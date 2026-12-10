import { Check, Copy, Link2 } from 'lucide-react';
import { useState } from 'react';
import { inviteUrl } from './invite';
import { partyServer, useParty } from './listenTogether';

export function PartyInviteControls({ code }: { code: string }) {
  const connection = useParty((s) => s.connection);
  const clockSynced = useParty((s) => s.clockSynced);
  const roundTripMs = useParty((s) => s.roundTripMs);
  const [copyStatus, setCopyStatus] = useState<{ target: 'code' | 'link'; copied: boolean } | null>(null);
  const status = connection === 'connecting'
    ? 'Connecting…'
    : connection === 'offline'
      ? 'Offline'
      : clockSynced ? 'In sync' : 'Syncing clocks…';

  async function copyInvite(target: 'code' | 'link') {
    try {
      await navigator.clipboard.writeText(target === 'code' ? code : inviteUrl(code, partyServer(), location.origin));
      setCopyStatus({ target, copied: true });
    } catch {
      setCopyStatus({ target, copied: false });
    }
  }

  const codeCopied = copyStatus?.target === 'code' && copyStatus.copied;
  const linkCopied = copyStatus?.target === 'link' && copyStatus.copied;
  const inSync = connection === 'live' && clockSynced;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1">
        <div className="inline-flex shrink-0 items-center rounded-artwork-sm bg-(--control-fill)">
          <button
            type="button"
            className="inline-flex min-h-(--compact-control-height) items-center gap-1.5 rounded-l-artwork-sm px-2 type-body-emphasized tracking-wider text-key hover:bg-(--control-active)"
            aria-label={`Copy party code ${code}`}
            data-tooltip="Copy party code"
            onClick={() => void copyInvite('code')}
          >
            {code}
            {codeCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          </button>
          <button type="button" className="grid size-(--compact-control-height) place-items-center rounded-r-artwork-sm border-l border-search-border text-secondary hover:bg-(--control-active) hover:text-primary" aria-label="Copy invite link" data-tooltip="Copy invite link" onClick={() => void copyInvite('link')}>
            {linkCopied ? <Check size={15} aria-hidden="true" /> : <Link2 size={15} aria-hidden="true" />}
          </button>
        </div>
        <div className="flex items-center gap-1.5 whitespace-nowrap type-callout text-secondary">
          <span className="size-1.5 rounded-full bg-quaternary data-synced:bg-green" data-synced={inSync || undefined} aria-hidden="true" />
          <span role="status">{status}</span>
          {inSync && (
            <span className="tabular-nums" title="Round-trip latency to the party server">
              <span aria-hidden="true">· </span><span className="sr-only">Round-trip latency: </span>{Math.round(roundTripMs)} ms
            </span>
          )}
        </div>
      </div>
      <span role="status" className="sr-only">{codeCopied ? 'Party code copied' : linkCopied ? 'Invite link copied' : ''}</span>
      {copyStatus && !copyStatus.copied && (
        <p role="alert" className="type-callout text-secondary">
          {copyStatus.target === 'code' ? 'Couldn’t copy the code.' : 'Couldn’t copy the link.'} You can share the code above.
        </p>
      )}
    </>
  );
}
