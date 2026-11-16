import { Check, Copy, Link2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { inviteUrl } from './invite';
import { partyServer, useParty } from './listenTogether';

export function PartyInviteControls({ code, action }: { code: string; action?: ReactNode }) {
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

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <button
          type="button"
          className="inline-flex min-h-(--compact-control-height) items-center gap-2 rounded-artwork-sm bg-(--control-fill) px-2.5 type-body-emphasized tracking-wider text-key hover:bg-(--control-active)"
          aria-label={`Copy party code ${code}`}
          data-tooltip="Copy party code"
          onClick={() => void copyInvite('code')}
        >
          {code}
          {codeCopied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 type-callout text-secondary">
          <span role="status">{status}</span>
          {connection === 'live' && clockSynced && (
            <span className="whitespace-nowrap tabular-nums" title="Round-trip latency to the party server">
              <span aria-hidden="true">· </span><span className="sr-only">Round-trip latency: </span>{roundTripMs} ms
            </span>
          )}
        </div>
        <button type="button" className="grid size-(--compact-control-height) shrink-0 place-items-center rounded-full text-secondary hover:bg-quaternary hover:text-primary" aria-label="Copy invite link" data-tooltip="Copy invite link" onClick={() => void copyInvite('link')}>
          {linkCopied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />}
        </button>
        {action && <div className="ml-auto">{action}</div>}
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
