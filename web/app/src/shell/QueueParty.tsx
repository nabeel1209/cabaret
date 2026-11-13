import { useMutation } from '@tanstack/react-query';
import { Settings } from 'lucide-react';
import { useState } from 'react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useSignedIn } from '@/data/music/queries';
import { useExtension } from '@/extension/useExtension';
import { cleanCode, CODE_LENGTH, inviteUrl, sanitizeServerUrl } from '@/party/invite';
import { DEFAULT_SERVER, messageOf, partyServer, previewParty, useParty, usePartySettings } from '@/party/listenTogether';
import { PartyAvatar } from '@/party/PartyAvatar';
import { usePartyMembership } from '@/party/useParty';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

const action = 'secondary-action';
const detail = 'type-body-reduced text-secondary';
type Membership = ReturnType<typeof usePartyMembership>;

function closeQueue() {
  const ui = useUi.getState();
  ui.closeSidePanel();
  if (ui.fullScreen) ui.setFullScreen(false);
}

export function QueueParty() {
  const code = useParty((s) => s.code);
  const sessionError = useParty((s) => s.error);
  const membership = usePartyMembership();
  const error = membership.error ? messageOf(membership.error) : sessionError;

  return (
    <section aria-label="Listen Together" className="mx-5 mb-3 flex-none space-y-2 rounded-[16px] border border-search-border bg-thin-material p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="type-title-2-emphasized">Listen Together</h4>
        <PrefetchLink
          to="/settings/listen-together"
          className="grid size-7 shrink-0 place-items-center rounded-[6px] text-secondary hover:bg-quaternary hover:text-primary focus-visible:bg-quaternary focus-visible:text-primary"
          onClick={closeQueue}
          aria-label="Listen Together settings"
          title="Listen Together settings"
        >
          <Settings size={16} aria-hidden="true" />
        </PrefetchLink>
      </div>
      {code ? <QueuePartyRoom key={code} code={code} membership={membership} /> : <QueuePartyLanding membership={membership} />}
      {membership.busy && <p role="status" className={detail}>Updating party…</p>}
      {error && <p role="alert" className="type-callout text-red">{error}</p>}
    </section>
  );
}

function QueuePartyLanding({ membership }: { membership: Membership }) {
  const signedIn = useSignedIn();
  const extension = useExtension();
  const server = usePartySettings((s) => sanitizeServerUrl(s.customServer) ?? DEFAULT_SERVER);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const preview = useMutation({ mutationFn: (target: { code: string; server: string }) => previewParty(target.code, target.server) });
  const cleaned = cleanCode(code);
  const busy = membership.busy || preview.isPending;
  const canJoin = signedIn && !!server && !busy;
  const target = preview.variables;
  const room = preview.data;

  return (
    <>
      {!joining && (
        <div className="flex flex-wrap gap-2">
          <button className={action} disabled={!canJoin} onClick={() => membership.submit({ type: 'start', autoplayEnabled: usePlayer.getState().autoplay })}>
            Start a Party
          </button>
          <button className={action} aria-expanded={false} disabled={busy} onClick={() => setJoining(true)}>
            Join with a Code
          </button>
        </div>
      )}
      {!signedIn && <p className={detail}>
        {extension.state === 'missing' ? (
          <><PrefetchLink to="/extension" onClick={closeQueue} className="text-key hover:underline">Install BitChord Extension</PrefetchLink> to sign in to YouTube Music.</>
        ) : 'Sign in to YouTube Music to start or join a party.'}
      </p>}
      {!server && <p className={detail}>Choose a party server in Listen Together settings.</p>}
      {joining && (room && target ? (
        <div className="space-y-2">
          <p className={detail}>
            {room.hostName ? `${room.hostName}’s party` : `Party ${target.code}`}
            {room.memberCount > 0 && ` · ${room.memberCount} of ${room.maxMembers} listening`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className={action} disabled={busy} onClick={() => preview.reset()}>Back</button>
            <button className="primary-action" disabled={!canJoin || room.isFull} onClick={() => membership.submit({ type: 'join', ...target })}>
              {room.isFull ? 'Party is full' : 'Join Party'}
            </button>
          </div>
        </div>
      ) : (
        <form className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2" onSubmit={(event) => {
          event.preventDefault();
          if (cleaned && canJoin) preview.mutate({ code: cleaned, server });
        }}>
          <input
            className="text-field w-full min-w-0 type-body-reduced tracking-wider uppercase"
            aria-label="Party code"
            autoFocus
            placeholder="ABC123"
            value={code}
            disabled={busy}
            onChange={(event) => {
              setCode(event.currentTarget.value.replace(/[^A-Za-z0-9]/g, '').slice(0, CODE_LENGTH).toUpperCase());
              preview.reset();
            }}
          />
          <button className="primary-action shrink-0" type="submit" disabled={!cleaned || !canJoin}>
            {preview.isPending ? 'Looking up…' : 'Look Up Party'}
          </button>
          {preview.isError && <p role="alert" className="col-span-full type-callout text-red">{messageOf(preview.error)}</p>}
        </form>
      ))}
      {joining && !room && (
        <button type="button" className="type-callout-emphasized text-key" onClick={() => { setJoining(false); preview.reset(); }}>Cancel</button>
      )}
    </>
  );
}

function QueuePartyRoom({ code, membership }: { code: string; membership: Membership }) {
  const members = useParty((s) => s.members);
  const maxMembers = useParty((s) => s.maxMembers);
  const you = useParty((s) => s.you?.memberId);
  const connection = useParty((s) => s.connection);
  const clockSynced = useParty((s) => s.clockSynced);
  const [copyStatus, setCopyStatus] = useState<'copied' | 'failed' | null>(null);
  const status = connection === 'connecting'
    ? 'Connecting…'
    : connection === 'offline'
      ? 'Offline'
      : clockSynced ? 'In sync' : 'Syncing clocks…';

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(inviteUrl(code, partyServer(), location.origin));
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  }

  return (
    <>
      <p role="status" className={detail}><span className="font-semibold tracking-wider text-primary">{code}</span> · {status}</p>
      {members.length > 0 && (
        <ul aria-label={`Members · ${members.length}/${maxMembers}`} role="list" className="flex flex-wrap gap-0.5">
          {members.map((member) => {
            const label = [
              `${member.displayName || 'Someone'}${member.memberId === you ? ' (you)' : ''}`,
              member.isHost && 'Host',
              !member.connected && 'Away',
            ].filter(Boolean).join(' · ');
            return (
              <li key={member.memberId} data-tooltip={label} tabIndex={0} className="grid size-8 shrink-0 place-items-center rounded-full border border-secondary/65">
                <PartyAvatar name={member.displayName} url={member.avatarUrl} size={24} />
                <span className="sr-only">{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="primary-action" onClick={() => void copyInvite()}>{copyStatus === 'copied' ? 'Link Copied' : 'Copy Invite Link'}</button>
        <button className={`${action} text-red`} disabled={membership.busy} onClick={() => membership.submit({ type: 'leave' })}>Leave Party</button>
      </div>
      {copyStatus === 'failed' && <p role="alert" className={detail}>Couldn’t copy the link. You can share the party code above.</p>}
    </>
  );
}
