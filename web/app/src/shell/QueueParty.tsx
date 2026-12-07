import { useMutation } from '@tanstack/react-query';
import { LogOut, Settings } from 'lucide-react';
import { useState } from 'react';
import { PrefetchLink } from '@/components/PrefetchLink';
import { useSignedIn } from '@/data/music/queries';
import { useExtension } from '@/extension/useExtension';
import { cleanCode, CODE_LENGTH, sanitizeServerUrl } from '@/party/invite';
import { DEFAULT_SERVER, messageOf, previewParty, useParty, usePartySettings } from '@/party/listenTogether';
import { PartyAvatar } from '@/party/PartyAvatar';
import { PartyInviteControls } from '@/party/PartyInviteControls';
import { DEFAULT_PARTY_SIZE, PartySizeSelect } from '@/party/PartySizeSelect';
import { PartySongRequests } from '@/party/PartySongRequests';
import { usePartyMembership } from '@/party/useParty';
import { usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';

const action = 'secondary-action';
const detail = 'type-body-reduced text-secondary';
const iconAction = 'grid size-(--compact-control-height) shrink-0 place-items-center rounded-full hover:bg-quaternary disabled:opacity-40';
const neutralIconAction = `${iconAction} text-secondary hover:text-primary`;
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
    <section aria-label="Listen Together" className="mx-(--panel-padding) mb-2.5 flex flex-none flex-col gap-2 rounded-artwork-md border border-search-border bg-thin-material px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="m-0 type-title-3-emphasized">Listen Together</h4>
        <div className="flex shrink-0 items-center">
          <PrefetchLink
            to="/settings/listen-together"
            className={neutralIconAction}
            aria-label="Listen Together settings"
            data-tooltip="Listen Together settings"
          >
            <Settings size={16} aria-hidden="true" />
          </PrefetchLink>
          {code && <button type="button" className={`${iconAction} text-secondary hover:text-destructive`} aria-label="Leave party" data-tooltip="Leave party" disabled={membership.busy} onClick={() => membership.submit({ type: 'leave' })}>
            <LogOut size={16} aria-hidden="true" />
          </button>}
        </div>
      </div>
      {code ? <QueuePartyRoom key={code} code={code} /> : <QueuePartyLanding membership={membership} />}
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
  const [maxMembers, setMaxMembers] = useState(DEFAULT_PARTY_SIZE);
  const preview = useMutation({ mutationFn: (target: { code: string; server: string }) => previewParty(target.code, target.server) });
  const cleaned = cleanCode(code);
  const busy = membership.busy || preview.isPending;
  const canJoin = signedIn && !!server && !busy;
  const target = preview.variables;
  const room = preview.data;

  return (
    <>
      {!joining && (
        <label className="flex items-center justify-between gap-2 type-body-reduced text-secondary">
          <span>Maximum participants</span>
          <PartySizeSelect value={maxMembers} disabled={busy} onChange={setMaxMembers} />
        </label>
      )}
      {!joining && (
        <div className="flex flex-wrap gap-2">
          <button className={action} disabled={!canJoin} onClick={() => membership.submit({ type: 'start', autoplayEnabled: usePlayer.getState().autoplay, maxMembers })}>
            Start a Party
          </button>
          <button className={action} aria-expanded={false} disabled={busy} onClick={() => setJoining(true)}>
            Join with a Code
          </button>
        </div>
      )}
      {!signedIn && <p className={detail}>
        {extension.state === 'missing' ? (
          <><PrefetchLink to="/extension" onClick={closeQueue} className="text-key hover:underline">Install Cabaret Extension</PrefetchLink> to sign in to YouTube Music.</>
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

function QueuePartyRoom({ code }: { code: string }) {
  const members = useParty((s) => s.members);
  const maxMembers = useParty((s) => s.maxMembers);
  const you = useParty((s) => s.you?.memberId);
  return (
    <>
      <PartyInviteControls code={code} />
      {members.length > 0 && (
        <ul aria-label={`Members · ${members.length}/${maxMembers}`} role="list" className="flex flex-wrap items-center gap-1.5">
          {members.map((member) => {
            const label = [
              `${member.displayName || 'Someone'}${member.memberId === you ? ' (you)' : ''}`,
              member.isHost && 'Host',
              !member.connected && 'Away',
            ].filter(Boolean).join(' · ');
            return (
              <li key={member.memberId} data-tooltip={label} tabIndex={0} className="grid size-6 shrink-0 place-items-center rounded-full border border-search-border">
                <PartyAvatar name={member.displayName} url={member.avatarUrl} size={20} />
                <span className="sr-only">{label}</span>
              </li>
            );
          })}
        </ul>
      )}
      <PartySongRequests sidebar />
    </>
  );
}
