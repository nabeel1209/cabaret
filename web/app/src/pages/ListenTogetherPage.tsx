import { useQuery } from '@tanstack/react-query';
import { Crown, LogOut, UserMinus } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { Tooltip } from '@/components/Tooltip';
import { useSignedIn } from '@/data/music/queries';
import { cleanCode } from '@/party/invite';
import {
  controlsLocked,
  DEFAULT_SERVER,
  messageOf,
  party,
  previewParty,
  savePartySettings,
  useParty,
  usePartySettings,
} from '@/party/listenTogether';
import { PartyAvatar } from '@/party/PartyAvatar';
import { PartyInviteControls } from '@/party/PartyInviteControls';
import { DEFAULT_PARTY_SIZE, PartySizeSelect } from '@/party/PartySizeSelect';
import { PartySongRequests } from '@/party/PartySongRequests';
import { usePartyMembership } from '@/party/useParty';
import { usePlayer } from '@/state/player';
import { Toggle } from './IntegrationSettings';
import { settingsUi } from './settingsStyles';

const lede = 'mx-4 mb-4 type-body-tall text-secondary';
const error = 'mx-4 mt-3 type-callout text-red';
const partyAction = 'primary-action';
const rowAction = 'compact-action';
// The code, large, as the phone shows it.
const invite = 'flex flex-col items-center gap-2.5 settings-group px-4 py-7 text-center';
const inviteCode = 'type-[700_40px/48px] tracking-[0.18em]';
type Membership = ReturnType<typeof usePartyMembership>;

function PartySize({ value, minimum = 2, disabled, onChange }: {
  value: number;
  minimum?: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className={settingsUi.controlRow}>
      <span className={settingsUi.rowText}>
        <span>Maximum participants</span>
        <span className={settingsUi.rowDetail}>Includes the host’s device.</span>
      </span>
      <PartySizeSelect value={value} minimum={minimum} disabled={disabled} onChange={onChange} />
    </label>
  );
}

/**
 * Listen Together (ListenTogetherScreen on the phone): start a party or join
 * one by code, then the party itself — its code and invite link, who's in it,
 * and the host's controls. Opened from Settings, and from an invite link
 * (`/invite/:code`), where joining waits for a tap: a browser only lets audio
 * start after the listener has interacted with the page.
 */
export default function ListenTogetherPage() {
  const params = useParams();
  const [search] = useSearchParams();
  const inviteCode = params.code ? cleanCode(params.code) : null;
  const inviteServer = search.get('server');
  const state = useParty();
  const signedIn = useSignedIn();
  const membership = usePartyMembership();
  const partyError = membership.error ? messageOf(membership.error) : state.error;
  const panel = useRef<HTMLDivElement>(null);

  return (
    <div ref={panel} className={state.code ? undefined : settingsUi.centered}>
      <Tooltip scope={panel} placement="above" />
      <PageHeader title="Listen Together" />
      <div className={state.code ? "mx-(--body-gutter)" : settingsUi.body}>
        {state.code ? (
          <InParty code={state.code} membership={membership} />
        ) : inviteCode ? (
          <InviteCard code={inviteCode} server={inviteServer} signedIn={signedIn} membership={membership} />
        ) : (
          <StartOrJoin signedIn={signedIn} membership={membership} />
        )}
        {partyError && <p className={error} role="alert">{partyError}</p>}
      </div>
    </div>
  );
}

function SignInFirst() {
  return (
    <p className={`${settingsUi.footer} mb-4`}>
      Listen Together uses your YouTube Music account for your name and picture in the party. Sign in on music.youtube.com,
      then come back.
    </p>
  );
}

function StartOrJoin({ signedIn, membership }: { signedIn: boolean; membership: Membership }) {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [maxMembers, setMaxMembers] = useState(DEFAULT_PARTY_SIZE);
  const settings = usePartySettings();
  const autoplay = usePlayer((s) => s.autoplay);

  return (
    <>
      <p className={lede}>
        Listen together on up to 10 devices. Anyone in the party can play, pause and skip unless the host limits playback controls.
      </p>
      {!signedIn && <SignInFirst />}
      <section className={settingsUi.group}>
        <PartySize value={maxMembers} disabled={membership.busy} onChange={setMaxMembers} />
        <div className={settingsUi.row}>
          <span className={settingsUi.rowText}>
            <span>Start a Party</span>
            <span className={settingsUi.rowDetail}>Whatever you’re playing comes with you.</span>
          </span>
          <button className={rowAction} disabled={!signedIn || membership.busy} onClick={() => membership.submit({ type: 'start', autoplayEnabled: autoplay, maxMembers })}>
            {membership.busy ? 'Please wait…' : 'Start'}
          </button>
        </div>
        <form
          className={settingsUi.controlRow}
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = cleanCode(code);
            if (cleaned) navigate(`/invite/${cleaned}`);
          }}
        >
          <span>Join with a Code</span>
          <span className="flex gap-2">
            <input
              className="text-field w-[110px] min-w-0 text-center type-body uppercase"
              value={code}
              maxLength={7}
              placeholder="ABC123"
              aria-label="Party code"
              onChange={(e) => setCode(e.currentTarget.value.toUpperCase())}
            />
            <button className={rowAction} type="submit" disabled={!cleanCode(code)}>
              Join
            </button>
          </span>
        </form>
      </section>

      <h2 className={settingsUi.sectionHeader}>You</h2>
      <section className={settingsUi.group}>
        <label className={settingsUi.controlRow}>
          <span>Name in parties</span>
          <input
            className={settingsUi.input}
            placeholder="Your YouTube name"
            value={settings.nickname}
            maxLength={80}
            onChange={(e) => savePartySettings({ nickname: e.currentTarget.value })}
          />
        </label>
        <label className={settingsUi.controlRow}>
          <span>Party server</span>
          <input
            className={settingsUi.input}
            placeholder={DEFAULT_SERVER ? new URL(DEFAULT_SERVER).host : 'party.example.com'}
            value={settings.customServer}
            onChange={(e) => savePartySettings({ customServer: e.currentTarget.value })}
          />
        </label>
      </section>
      <p className={settingsUi.footer}>Leave the server empty to use Cabaret’s. Anyone joining your party uses the server it’s on.</p>
    </>
  );
}

/** An invite: who's in it, then a tap to join (the tap also lets the browser start audio). */
function InviteCard({ code, server, signedIn, membership }: { code: string; server: string | null; signedIn: boolean; membership: Membership }) {
  const preview = useQuery({ queryKey: ['party', 'preview', code, server], queryFn: () => previewParty(code, server), retry: false });
  const data = preview.data;
  return (
    <div className={invite}>
      <p className={inviteCode}>{code}</p>
      {preview.isPending && <p className={settingsUi.footer}>Looking up the party…</p>}
      {preview.isError && <p className={error}>{messageOf(preview.error)}</p>}
      {data && (
        <>
          <p className={lede}>
            {data.hostName ? `${data.hostName}’s party` : 'A Listen Together party'}
            {data.memberCount ? ` · ${data.memberCount} of ${data.maxMembers} listening` : ''}
          </p>
          <div className="flex gap-1.5">
            {data.members.map((m, i) => (
              <span className="inline-flex" key={i} data-tooltip={m.displayName || 'Someone'} role="img" aria-label={m.displayName || 'Someone'}>
                <PartyAvatar name={m.displayName} url={m.avatarUrl} size={36} />
              </span>
            ))}
          </div>
        </>
      )}
      {!signedIn && <SignInFirst />}
      <button
        className={`${partyAction} mt-1.5 px-7 py-2.5 type-title-3-emphasized`}
        disabled={!signedIn || membership.busy || data?.isFull || preview.isError}
        onClick={() => membership.submit({ type: 'join', code, server })}
      >
        {data?.isFull ? 'This party is full' : membership.busy ? 'Please wait…' : 'Tap to Join'}
      </button>
    </div>
  );
}

function InParty({ code, membership }: { code: string; membership: Membership }) {
  const state = useParty();
  const navigate = useNavigate();
  const isHost = state.you?.isHost === true;
  const locked = controlsLocked(state);

  return (
    <>
      <section aria-label="Party invitation" className="settings-group flex items-center justify-between gap-2 px-(--panel-padding) py-3">
        <div className="flex min-w-0 flex-col gap-2">
          <h2 className="type-title-3-emphasized">Your party code</h2>
          <PartyInviteControls key={code} code={code} />
        </div>
        <button
          type="button"
          className="inline-flex min-h-(--compact-control-height) shrink-0 items-center gap-1.5 rounded-artwork-sm px-2 type-body-emphasized text-red hover:bg-quaternary disabled:opacity-45"
          disabled={membership.busy}
          onClick={() => membership.submit({ type: 'leave' }, () => navigate('/settings/listen-together'))}
        >
          <LogOut size={15} aria-hidden="true" />
          Leave Party
        </button>
      </section>

      <div className="settings-columns mt-6">
        <div className="min-w-0">
          <h2 className={settingsUi.sectionHeader}>
            Listening · {state.members.length} of {state.maxMembers}
          </h2>
          <section className={settingsUi.group}>
            {state.members.map((m) => (
              <div key={m.memberId} className={settingsUi.integration}>
                <span className="inline-flex" data-tooltip={m.displayName || 'Someone'}>
                  <PartyAvatar name={m.displayName} url={m.avatarUrl} />
                </span>
                <span className={`${settingsUi.integrationName} truncate`}>
                  {m.displayName || 'Someone'}
                  {m.memberId === state.you?.memberId && <span className="text-secondary"> (you)</span>}
                </span>
                <span className={settingsUi.value}>
                  {m.isHost && <Crown size={14} aria-label="Host" />}
                  <span className="size-2 rounded-full bg-quaternary data-on:bg-green" data-on={m.connected || undefined} title={m.connected ? 'Connected' : 'Reconnecting'} />
                  {isHost && m.memberId !== state.you?.memberId && (
                    <button className={settingsUi.inlineButton} onClick={() => party.kick(m.memberId)} title="Remove from the party">
                      <UserMinus size={13} />
                    </button>
                  )}
                </span>
              </div>
            ))}
          </section>

        </div>
        <div className="min-w-0">
          <h2 className={settingsUi.sectionHeader}>Party</h2>
          <section className={settingsUi.group}>
            {isHost && (
              <PartySize
                value={state.maxMembers}
                minimum={state.members.length}
                disabled={state.connection !== 'live' || membership.busy}
                onChange={party.setMaxMembers}
              />
            )}
            <Toggle
              label="AutoPlay"
              detail="Keep the party going with similar music when the queue runs out."
              checked={state.playback.autoplayEnabled}
              onChange={(on) => !locked && party.setAutoplay(on)}
            />
            {isHost && (
              <Toggle
                label="Only I control the music"
                detail={state.supportsSongRequests ? 'Guests can send song requests for you to approve.' : 'Others can listen but not play, pause, skip or change the queue.'}
                checked={state.hostOnlyControl}
                onChange={party.setHostOnlyControl}
              />
            )}
          </section>
          {locked && <p className={settingsUi.footer}>The host controls the music in this party. You can still pause your own device.</p>}

          <PartySongRequests />

          {state.activity.length > 0 && (
            <>
              <h2 className={settingsUi.sectionHeader}>Activity</h2>
              <section className={settingsUi.group}>
                {state.activity.slice(0, 8).map((a, i) => (
                  <div key={i} className={`${settingsUi.row} gap-3`}>
                    <span className="inline-flex" data-tooltip={a.by}><PartyAvatar name={a.by} /></span>
                    <span className={`${settingsUi.rowText} flex-1`}>
                      <span>
                        {a.by} · {a.action}
                      </span>
                      {a.detail && <span className={settingsUi.rowDetail}>{a.detail}</span>}
                    </span>
                    <span className={settingsUi.rowDetail}>{new Date(a.atMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
                  </div>
                ))}
              </section>
            </>
          )}

        </div>
      </div>
    </>
  );
}
