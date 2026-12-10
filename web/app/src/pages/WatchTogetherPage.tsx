import { Link2, MonitorPlay, Users } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { formatDuration } from '@/components/music/links';
import { PageHeader } from '@/components/PageHeader';
import { PartyAvatar } from '@/party/PartyAvatar';
import { leaveParty, useParty } from '@/party/listenTogether';
import { pauseMusicForWatch } from '@/state/player';
import {
  enterWatchRoom, leaveWatchRoom, savedWatchSession, WATCH_PATH, watchCode, watchPath, WatchRoomConnection,
  youtubeVideoId, type WatchPlayback,
} from '@/watch/room';
import { useWatchPlayer } from '@/watch/useWatchPlayer';

const action = 'primary-action min-h-11 justify-center px-4 type-body-reduced';
const secondary = 'compact-action min-h-11 gap-1.5 px-3 type-body-reduced';
const field = 'text-field min-h-11 w-full min-w-0 type-body-reduced';
const panel = 'settings-group px-4 py-4 sm:px-5';
const paragraph = 'type-body-tall text-secondary';
const errorStyle = 'type-body-tall text-red';

export default function WatchTogetherPage() {
  const { code: rawCode } = useParams();
  const code = rawCode ? watchCode(rawCode) : null;
  const saved = savedWatchSession();
  const inListenParty = useParty((state) => !!state.code);
  if (rawCode && !code) {
    return (
      <>
        <PageHeader title="Watch Together" />
        <div className="mx-(--body-gutter) space-y-3">
          <p role="alert" className={errorStyle}>This invite doesn’t contain a six-character room code.</p>
          <Link to={WATCH_PATH} className={secondary}>Back to Watch Together</Link>
        </div>
      </>
    );
  }
  if (code && saved?.code === code && inListenParty) {
    return (
      <>
        <PageHeader title="Watch Together" />
        <div className="mx-(--body-gutter) grid justify-items-start gap-3">
          <p className={paragraph}>You’re in a Listen Together party. Leave it to reopen room {code}.</p>
          <button type="button" className={action} onClick={() => void leaveParty()}>Leave Listen Together and reopen room</button>
          <Link to={WATCH_PATH} className={secondary}>Back to Watch Together</Link>
        </div>
      </>
    );
  }
  return code && saved?.code === code
    ? <WatchRoom key={saved.token} session={saved} />
    : <WatchEntry key={code ?? 'lobby'} code={code} />;
}

function WatchEntry({ code }: { code: string | null }) {
  const [name, setName] = useState('');
  const [inputCode, setInputCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const operation = useRef<AbortController | null>(null);
  const navigate = useNavigate();
  const resume = savedWatchSession();

  useEffect(() => () => operation.current?.abort(), []);

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const displayName = name.trim();
    if (!displayName || operation.current) return;
    if (new TextEncoder().encode(displayName).length > 80) {
      setError('This display name is too long. Try a shorter name.');
      return;
    }
    const inListenParty = !!useParty.getState().code;
    if (inListenParty && !window.confirm('Leave Listen Together to enter this watch room?')) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError(null);
    try {
      const roomCode = await enterWatchRoom(displayName, code, controller.signal);
      if (useParty.getState().code) void leaveParty();
      navigate(watchPath(roomCode), { replace: !!code });
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Couldn’t open the watch room.');
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function openInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = watchCode(inputCode);
    if (cleaned) navigate(watchPath(cleaned));
  }

  return (
    <div className="mx-auto max-w-[560px]">
      <PageHeader title="Watch Together" />
      <div className="mx-(--body-gutter) grid gap-3">
        {!code && resume && <Link className={secondary} to={watchPath(resume.code)}>Reopen room {resume.code}</Link>}
        <form onSubmit={(event) => void enter(event)} className={`${panel} grid gap-3`}>
          <h2 className="type-title-1-emphasized">{code ? `Join room ${code}` : 'Create a room'}</h2>
          <label className="grid gap-1.5 type-body-emphasized">
            Display name
            <input className={field} autoComplete="nickname" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          {error && <p role="alert" className={errorStyle}>{error}</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={action} disabled={busy || !name.trim()}>
              {busy ? 'Opening room…' : code ? 'Join room' : 'Create room'}
            </button>
            {code && <Link to={WATCH_PATH} className={secondary}>Use a different code</Link>}
          </div>
          <WatchPrivacy joining />
        </form>
        {!code && (
          <form onSubmit={openInvite} className={`${panel} grid gap-3`}>
            <h2 className="type-title-1-emphasized">Join with a code</h2>
            <label className="grid gap-1.5 type-body-emphasized">
              Room code
              <input className={`${field} max-w-48 uppercase tracking-wider`} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABC123" value={inputCode} onChange={(event) => setInputCode(event.target.value)} />
            </label>
            <div><button className={secondary} type="submit" disabled={!watchCode(inputCode)}>Find room</button></div>
          </form>
        )}
      </div>
    </div>
  );
}

function WatchPrivacy({ joining = false }: { joining?: boolean }) {
  return (
    <details className={paragraph}>
      <summary className="w-fit cursor-pointer rounded-sm text-key">
        {joining ? 'By continuing, you agree to the privacy notice and YouTube Terms of Service' : 'Privacy and YouTube terms'}
      </summary>
      <p className="mt-2">
        Cabaret shares your display name, the video you load, and playback timing with room members. Rooms are temporary.
        Cabaret uses your IP address to limit repeated room requests and stores a membership token for this tab so you can reconnect. The embedded player is supplied by
        YouTube and may use cookies, receive your IP address and the Cabaret site origin, and show ads.
      </p>
      <p className="mt-2">
        <a className="text-key underline" href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms of Service</a>
        {' · '}
        <a className="text-key underline" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>
      </p>
    </details>
  );
}

function WatchRoom({ session }: { session: NonNullable<ReturnType<typeof savedWatchSession>> }) {
  const [room] = useState(() => new WatchRoomConnection(session));
  const state = useSyncExternalStore(room.subscribe, room.getSnapshot);
  const navigate = useNavigate();
  const snapshot = state.snapshot;
  const isHost = snapshot?.members.some((member) => member.memberId === state.memberId && member.isHost) ?? false;
  const host = snapshot?.members.find((member) => member.isHost);
  const live = state.connection === 'live';
  const enabled = live && state.clockSynced;
  const [changeVideo, setChangeVideo] = useState(false);

  useEffect(() => room.start(), [room]);
  useEffect(() => pauseMusicForWatch(), []);

  function leave() {
    room.stop();
    leaveWatchRoom(session);
    navigate(WATCH_PATH, { replace: true });
  }

  if (state.connection === 'closed') {
    return (
      <>
        <PageHeader title="Watch Together" />
        <div className="mx-(--body-gutter) grid justify-items-start gap-3">
          <p className={errorStyle} role="alert">{state.error}</p>
          <Link to={WATCH_PATH} className={secondary}>Back to Watch Together</Link>
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Watch Together" action={<WatchInvite code={session.code} />} />
      <div className="mx-(--body-gutter) grid gap-4 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 type-body-tall text-secondary" role="status">
            <span className={`size-2 shrink-0 rounded-full ${enabled ? 'bg-green' : 'bg-secondary'}`} aria-hidden="true" />
            <span>Room <b className="tracking-wider text-primary">{session.code}</b> · {enabled ? 'Connected' : live ? 'Syncing clocks…' : state.connection === 'reconnecting' ? 'Reconnecting…' : 'Connecting…'}</span>
          </p>
          <button type="button" className={secondary} onClick={leave}>Leave room</button>
        </div>
        {state.error && <p role="alert" className={errorStyle}>{state.error}</p>}
        {snapshot && (
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(170px,24%)]">
            <section className="min-w-0" aria-label="Room video">
              {snapshot.playback.videoId ? (
                <WatchVideo key={snapshot.playback.videoId} {...{ room, enabled, isHost }} playback={snapshot.playback} pending={state.pending} hostName={host?.displayName} change={() => setChangeVideo((show) => !show)} />
              ) : (
                <div className={`${panel} grid min-h-[200px] content-center gap-2`}>
                  <MonitorPlay size={24} className="text-key" aria-hidden="true" />
                  <h2 className="type-title-1-emphasized">{isHost ? 'Add a YouTube video' : 'Waiting for a video'}</h2>
                  {!isHost && <p className={paragraph}>{host?.displayName ? `${host.displayName} will choose a video.` : 'The host will choose a video.'}</p>}
                  {isHost && <VideoLinkForm key={snapshot.playback.seq} disabled={!enabled || state.pending} selectVideo={(videoId) => room.control({ action: 'setVideo', videoId })} />}
                </div>
              )}
              {isHost && snapshot.playback.videoId && changeVideo && (
                <div className={`${panel} mt-3`}>
                  <VideoLinkForm disabled={!enabled || state.pending} selectVideo={(videoId) => {
                    room.control({ action: 'setVideo', videoId });
                    setChangeVideo(false);
                  }} />
                </div>
              )}
            </section>
            <aside className={panel} aria-label="People in the room">
              <div className="flex items-center justify-between gap-2">
                <h2 className="type-title-2-emphasized">In the room</h2>
                <span className="flex items-center gap-1 type-callout text-secondary" aria-label={`${snapshot.members.length} of ${snapshot.maxMembers} seats`}>
                  <Users size={14} aria-hidden="true" />{snapshot.members.length}/{snapshot.maxMembers}
                </span>
              </div>
              <ul className="mt-3 grid gap-2">
                {[...snapshot.members].sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.joinedAtMs - b.joinedAtMs).map((member) => (
                  <li key={member.memberId} className="flex items-center gap-2 type-body-reduced">
                    <PartyAvatar name={member.displayName} size={28} />
                    <span className="min-w-0 break-words">{member.displayName}{member.memberId === state.memberId ? ' (you)' : ''}</span>
                    <span className="ml-auto shrink-0 type-callout text-secondary">
                      {member.isHost ? 'Host' : ''}{!member.connected ? member.isHost ? ' · Away' : 'Away' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )}
        <WatchPrivacy />
      </div>
    </>
  );
}

function WatchInvite({ code }: { code: string }) {
  const [message, setMessage] = useState('');
  const [fallback, setFallback] = useState(false);
  const href = new URL(watchPath(code), location.origin).href;
  async function copy() {
    try {
      await navigator.clipboard.writeText(href);
      setMessage('Invite link copied.');
      setFallback(false);
    } catch {
      setMessage('Select and copy the invite link.');
      setFallback(true);
    }
  }
  return (
    <details className="relative">
      <summary className={`${secondary} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}><Link2 size={15} aria-hidden="true" /> Invite</summary>
      <div className="settings-group absolute end-0 z-10 mt-2 grid w-[min(252px,80vw)] gap-2 bg-(--field-fill) p-3">
        <p className="type-body-tall">Room code <b className="select-all tracking-wider">{code}</b></p>
        <button type="button" className={secondary} onClick={() => void copy()}>Copy invite link</button>
        {fallback && <input className={field} value={href} readOnly aria-label="Invite link" onFocus={(event) => event.target.select()} />}
        {message && <p role="status" className={paragraph}>{message}</p>}
      </div>
    </details>
  );
}

function VideoLinkForm({ disabled, selectVideo }: { disabled: boolean; selectVideo: (videoId: string) => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const videoId = youtubeVideoId(value);
    setError(!videoId);
    if (videoId) selectVideo(videoId);
  }
  return (
    <form onSubmit={submit} className="grid gap-2">
      <label className="grid gap-1.5 type-body-emphasized">
        YouTube link
        <input type="url" className={field} placeholder="https://www.youtube.com/watch?v=…" value={value} required aria-invalid={error} onChange={(event) => { setValue(event.target.value); setError(false); }} />
      </label>
      {error && <p role="alert" className={errorStyle}>Enter a link to a YouTube video or Short.</p>}
      <div><button type="submit" className={action} disabled={disabled || !value.trim()}>Load video</button></div>
    </form>
  );
}

function WatchVideo({ room, playback, enabled, isHost, pending, hostName, change }: {
  room: WatchRoomConnection; playback: WatchPlayback; enabled: boolean; isHost: boolean; pending: boolean; hostName?: string; change: () => void;
}) {
  const { mount, status, sync, retry } = useWatchPlayer(playback, room, enabled, isHost, pending);
  const playing = playback.status === 'playing';
  const [draft, setDraft] = useState<number | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const durationMs = Math.floor(status.duration * 1_000);
  const controlsDisabled = !enabled || pending;

  useEffect(() => { pendingSeek.current = null; setDraft(null); }, [playback.seq, enabled]);

  function commitSeek() {
    if (pendingSeek.current === null) return;
    if (!controlsDisabled) room.control({ action: 'seek', positionMs: pendingSeek.current });
    pendingSeek.current = null;
    setDraft(null);
  }

  return (
    <>
      <div ref={mount} className="relative aspect-video min-h-[200px] w-full bg-black [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:block [&>iframe]:size-full [&>iframe]:border-0" />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <a className="type-body-emphasized text-key underline underline-offset-2" href={`https://www.youtube.com/watch?v=${playback.videoId}`} target="_blank" rel="noreferrer">Open on YouTube</a>
        {isHost && <button type="button" className={secondary} onClick={change}>Change video</button>}
      </div>
      {status.error ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p role="alert" className={errorStyle}>{status.error}</p>
          <button type="button" className={secondary} onClick={retry}>Retry player</button>
        </div>
      ) : !status.ready && <p className={paragraph} role="status">Loading the YouTube player…</p>}
      <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2 border-t border-search-border pt-3">
        {isHost ? (
          <>
            <button type="button" className={action} disabled={controlsDisabled} onClick={() => room.control({ action: playing ? 'pause' : 'play' })}>
              {playing ? 'Pause for everyone' : playback.status === 'ended' ? 'Replay for everyone' : 'Play for everyone'}
            </button>
            <div className="flex min-w-48 flex-1 items-center gap-2">
              <input type="range" aria-label="Seek for everyone" aria-valuetext={formatDuration(draft === null ? status.position : draft / 1_000)}
                min={0} max={durationMs || 1} step={1000} value={Math.min(durationMs, draft ?? status.position * 1_000)}
                disabled={controlsDisabled || durationMs < 1_000} className="min-h-11 min-w-0 flex-1 accent-(--keyColor)"
                onChange={(event) => { pendingSeek.current = Number(event.target.value); setDraft(pendingSeek.current); }}
                onPointerUp={commitSeek} onPointerCancel={() => { pendingSeek.current = null; setDraft(null); }}
                onKeyUp={commitSeek} onBlur={commitSeek} />
              <span className="whitespace-nowrap type-callout tabular-nums text-secondary">{formatDuration(draft === null ? status.position : draft / 1_000)} / {durationMs ? formatDuration(status.duration) : '–:–'}</span>
            </div>
          </>
        ) : (
          <p className={`${paragraph} mr-auto`}>{hostName ? `${hostName} controls playback for the room.` : 'The host controls playback for the room.'}</p>
        )}
        {status.ready && (!isHost || status.blocked || status.pausedHere) && (
          <button type="button" className={status.blocked ? action : secondary} disabled={!enabled} onClick={sync}>
            {status.blocked ? 'Enable playback' : 'Sync to room'}
          </button>
        )}
      </div>
      {status.pausedHere && !status.blocked && <p role="status" className={paragraph}>Playback is paused on this device.</p>}
    </>
  );
}
