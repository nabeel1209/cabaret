import { create } from 'zustand';
import { config } from '@/config';
import { ytAuthSnapshot } from '@/extension/useYtAuth';
import { ServerClock } from './clock';
import { cleanCode, CODE_LENGTH, sanitizeServerUrl } from './invite';
import {
  EMPTY_PLAYBACK,
  EMPTY_QUEUE,
  memberOf,
  playbackOf,
  queueOf,
  snapshotOf,
  songRequestsOf,
  type JoinRequest,
  type PartyActivity,
  type PartyMember,
  type PartyMembership,
  type PartyPlayback,
  type PartyPreview,
  type PartyQueue,
  type PartySongRequest,
  type PartyTrack,
} from './models';

/**
 * Listen Together, the client half (ListenTogether.kt): membership, the
 * socket, the clock, and the controls any member may send. It doesn't touch
 * the player. What it publishes is [partyPositionMs], where this device ought
 * to be right now; partySync.ts binds that to the player.
 *
 * Nothing acts on "play now". The server holds a position and the server time
 * it was true at; [clock] measures this device's offset; the playhead is
 * arithmetic. Sequence numbers drop stale states, the server re-states the
 * truth every few seconds, and the socket loop assumes the socket will die.
 *
 * Unlike the phone, a reload doesn't end the party: the code and token are
 * kept for the tab's session (sessionStorage), and the reconnect lands inside
 * the server's 45 s grace, so a refresh is invisible to everyone else.
 */

/** Empty only in a dev build run without VITE_PARTY_SERVER_URL; parties then need a custom server. */
export const DEFAULT_SERVER = sanitizeServerUrl(config.partyServerUrl) ?? '';
export const MAX_UPCOMING = 25;
const PING_INTERVAL_MS = 15_000;
const REPORT_INTERVAL_MS = 10_000;
const DEFAULT_CONTROL_BYTES = 16 * 1024;
const KICK_BLOCK_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_LIMIT = 100;
/** Failed connects in a row before asking the server whether the membership still exists. */
const CHECK_AFTER_FAILURES = 3;
const UNREACHABLE = 'Couldn’t reach the party server.';

export type Connection = 'offline' | 'connecting' | 'live';

export interface PartyState {
  code: string | null;
  you: PartyMember | null;
  members: PartyMember[];
  maxMembers: number;
  hostOnlyControl: boolean;
  playback: PartyPlayback;
  /** Held apart from [playback] because it arrives apart; replaced only when it changed. */
  queue: PartyQueue;
  songRequests: PartySongRequest[];
  songRequestResult: { title: string; approved: boolean } | null;
  connection: Connection;
  supportsQueueStart: boolean;
  supportsSongRequests: boolean;
  maxControlBytes: number;
  /** False until the first round trip; the playhead is a guess until then. */
  clockSynced: boolean;
  roundTripMs: number;
  error: string | null;
  /** The last 100 actions this session. */
  activity: PartyActivity[];
}

const IDLE: PartyState = {
  code: null,
  you: null,
  members: [],
  maxMembers: 5,
  hostOnlyControl: false,
  playback: EMPTY_PLAYBACK,
  queue: EMPTY_QUEUE,
  songRequests: [],
  songRequestResult: null,
  connection: 'offline',
  supportsQueueStart: false,
  supportsSongRequests: false,
  maxControlBytes: DEFAULT_CONTROL_BYTES,
  clockSynced: false,
  roundTripMs: 0,
  error: null,
  activity: [],
};

export const useParty = create<PartyState>()(() => IDLE);

/** True for a listener in a party whose host has taken control of it. */
export function controlsLocked(state: PartyState = useParty.getState()): boolean {
  return !!state.code && state.hostOnlyControl && state.you?.isHost !== true;
}

export function canRequestSongs(state: PartyState): boolean {
  return state.supportsSongRequests && !!state.you && controlsLocked(state);
}

export class PartyError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

// ---- Settings: the server, a nickname -------------------------------------------------

const SETTINGS_KEY = 'bitchord:party';
const SESSION_KEY = 'bitchord:party-session';

interface Settings {
  customServer: string;
  nickname: string;
}

export function partySettings(): Settings {
  try {
    return { customServer: '', nickname: '', ...(JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { customServer: '', nickname: '' };
  }
}

export const usePartySettings = create<Settings>(() => partySettings());

export function savePartySettings(change: Partial<Settings>): void {
  const next = { ...partySettings(), ...change };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  usePartySettings.setState(next);
}

/** The server parties are made on: the custom one if set, else BitChord's. */
export function idleServer(): string {
  return sanitizeServerUrl(partySettings().customServer) ?? DEFAULT_SERVER;
}

// ---- Membership --------------------------------------------------------------------

let token: string | null = null;
let server: string | null = null;
export const clock = new ServerClock();

function deviceId(): string {
  let id = localStorage.getItem('bitchord:deviceId');
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem('bitchord:deviceId', id);
  }
  return id;
}

async function sha256(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Who this device jams as: the YouTube Music account it's signed in with
 * (prompt §8; the phone requires a signed-in account too). The id is a hash of
 * the login and channel, never either of them.
 */
async function identity(): Promise<Omit<JoinRequest, 'maxMembers' | 'autoplayEnabled'>> {
  const auth = ytAuthSnapshot();
  const active = auth.signedIn ? auth.active : null;
  if (!active) throw new PartyError('not_signed_in', 'Sign in to YouTube Music to listen together.');
  const name = partySettings().nickname.trim() || active.name;
  return {
    userId: (await sha256(`${active.authUser}:${active.id}`)).slice(0, 32),
    deviceId: deviceId(),
    displayName: name,
    avatarUrl: active.avatarUrl?.startsWith('http') ? active.avatarUrl : null,
  };
}

async function errorOf(response: Response): Promise<PartyError> {
  const body = (await response.json().catch(() => null)) as { error?: string; message?: string } | null;
  return new PartyError(
    body?.error || `http_${response.status}`,
    body?.message || (response.status === 422 ? 'This account can’t be used to jam.' : `The party server said ${response.status}.`),
    response.status,
  );
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers } });
  } catch {
    throw new PartyError('unreachable', UNREACHABLE);
  }
  if (!response.ok) throw await errorOf(response);
  return (await response.json()) as T;
}

function adoptMembership(base: string, membership: PartyMembership): string {
  token = membership.token;
  server = base;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code: membership.code, token, server }));
  clock.reset();
  const party = snapshotOf(membership.party);
  useParty.setState({
    ...IDLE,
    code: membership.code,
    you: memberOf(membership.you),
    members: party.members,
    maxMembers: party.maxMembers,
    hostOnlyControl: party.hostOnlyControl,
    playback: party.playback,
    queue: party.queue,
    songRequests: party.songRequests,
    connection: 'connecting',
    activity: useParty.getState().activity,
  });
  connect();
  return membership.code;
}

export async function createParty(options: { maxMembers?: number; autoplayEnabled: boolean }): Promise<string> {
  if (useParty.getState().code) await leaveParty();
  const base = idleServer();
  try {
    const membership = await request<PartyMembership>(`${base}/api/parties`, {
      method: 'POST',
      body: JSON.stringify({ ...(await identity()), maxMembers: options.maxMembers ?? 5, autoplayEnabled: options.autoplayEnabled }),
    });
    return adoptMembership(base, membership);
  } catch (error) {
    useParty.setState({ error: messageOf(error) });
    throw error;
  }
}

/**
 * Joins [code], on [serverUrl] when an invite named one. Target first, as
 * switchPartyWithRecovery does: the party this device is already in is only
 * given up once the new one has said yes.
 */
export async function joinParty(rawCode: string, serverUrl?: string | null): Promise<string> {
  const code = cleanCode(rawCode);
  if (!code) throw new PartyError('bad_code', `A party code is ${CODE_LENGTH} letters or digits.`);
  refuseIfRecentlyKicked(code);
  const base = sanitizeServerUrl(serverUrl) ?? idleServer();
  const current = useParty.getState();
  if (current.code === code && server === base) return code;
  try {
    const membership = await request<PartyMembership>(`${base}/api/parties/${code}/join`, {
      method: 'POST',
      body: JSON.stringify(await identity()),
    });
    const previous = current.code && token && server ? { code: current.code, token, server } : null;
    disconnect();
    if (previous) void releaseSlot(previous.server, previous.code, previous.token);
    return adoptMembership(base, membership);
  } catch (error) {
    useParty.setState({ error: messageOf(error) });
    throw error;
  }
}

export async function previewParty(rawCode: string, serverUrl?: string | null): Promise<PartyPreview> {
  const code = cleanCode(rawCode);
  if (!code) throw new PartyError('bad_code', `A party code is ${CODE_LENGTH} letters or digits.`);
  refuseIfRecentlyKicked(code);
  const base = sanitizeServerUrl(serverUrl) ?? idleServer();
  try {
    return await request<PartyPreview>(`${base}/api/parties/${code}/preview`);
  } catch (error) {
    // A server that predates /preview answers its router's plain-text 404: still joinable.
    if (error instanceof PartyError && error.code === 'http_404') {
      return { code, hostName: '', memberCount: 0, maxMembers: 5, isFull: false, members: [] };
    }
    throw error;
  }
}

function releaseSlot(base: string, code: string, held: string): Promise<void> {
  return fetch(`${base}/api/parties/${code}/leave`, { method: 'POST', headers: { Authorization: `Bearer ${held}` } })
    .then(() => undefined)
    .catch(() => undefined);
}

export async function leaveParty(): Promise<void> {
  const { code } = useParty.getState();
  const held = token;
  const base = server;
  disconnect();
  token = null;
  server = null;
  sessionStorage.removeItem(SESSION_KEY);
  clock.reset();
  useParty.setState({ ...IDLE, activity: useParty.getState().activity });
  if (code && held && base) await releaseSlot(base, code, held);
}

/** Picks a party back up after a reload, inside the server's grace period. */
export function resumeSession(): void {
  if (useParty.getState().code) return;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as { code: string; token: string; server: string } | null;
    if (!saved?.code || !saved.token || !saved.server) return;
    token = saved.token;
    server = saved.server;
    useParty.setState({ ...IDLE, code: saved.code, connection: 'connecting' });
    connect();
  } catch {
    sessionStorage.removeItem(SESSION_KEY);
  }
}

export function partyServer(): string | null {
  return server;
}

// ---- Recent kicks (a door that stays shut on this device for a day) ------------------------

const KICKS_KEY = 'bitchord:party-kicked';

function recentKicks(): Record<string, number> {
  try {
    const all = JSON.parse(localStorage.getItem(KICKS_KEY) ?? '{}') as Record<string, number>;
    return Object.fromEntries(Object.entries(all).filter(([, until]) => until > Date.now()));
  } catch {
    return {};
  }
}

function recordKick(code: string): void {
  localStorage.setItem(KICKS_KEY, JSON.stringify({ ...recentKicks(), [code]: Date.now() + KICK_BLOCK_MS }));
}

function refuseIfRecentlyKicked(code: string): void {
  if (recentKicks()[code]) throw new PartyError('kicked', 'You were removed from this party. You can rejoin tomorrow.');
}

// ---- Controls (any member, unless the host has taken control) -------------------------------

let socket: WebSocket | null = null;

function send(frame: Record<string, unknown>): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(frame));
}

function control(action: string, body: Record<string, unknown> = {}): void {
  if (!controlsLocked()) sendControl(action, body);
}

function sendControl(action: string, body: Record<string, unknown>): void {
  const state = useParty.getState();
  if (!state.code) return;
  const ws = socket;
  if (state.connection !== 'live' || ws?.readyState !== WebSocket.OPEN) {
    useParty.setState({ error: 'Connecting to the party. Try again when it’s live.' });
    return;
  }
  const frame = JSON.stringify({ type: 'control', action, ...body });
  if (new TextEncoder().encode(frame).length > state.maxControlBytes) {
    useParty.setState({ error: 'This update is too large for the party. Try fewer tracks.' });
    return;
  }
  ws.send(frame);
}

// Keep the selected track and its neighbors inside the default socket message limit.
function sendQueue(queue: PartyTrack[], index: number, options: Record<string, unknown> = {}): void {
  let items = queue.map(({ addedBy: _addedBy, ...track }) => track);
  const body = () => ({ queue: items, queueIndex: index, ...options });
  const encoder = new TextEncoder();
  const limit = useParty.getState().maxControlBytes;
  const oversized = () => encoder.encode(JSON.stringify({ type: 'control', action: 'setQueue', ...body() })).length > limit;
  if (oversized()) items = items.map((track) => ({ ...track, thumbnailUrl: null }));
  while (oversized() && items.length > 1) {
    if (index > 0) {
      items = items.slice(1);
      index--;
    } else {
      items = items.slice(0, -1);
    }
  }
  control('setQueue', body());
}

export const party = {
  play: (positionMs?: number, ifPlaybackSeq?: number) =>
    control('play', { positionMs: positionMs === undefined ? undefined : Math.round(positionMs), ifPlaybackSeq }),
  pause: (positionMs?: number, ifPlaybackSeq?: number) =>
    control('pause', { positionMs: positionMs === undefined ? undefined : Math.round(positionMs), ifPlaybackSeq }),
  seek: (positionMs: number, ifPlaybackSeq?: number) => control('seek', { positionMs: Math.round(positionMs), ifPlaybackSeq }),
  next: (ifPlaybackSeq?: number, positionMs?: number) =>
    control('next', { ifPlaybackSeq, positionMs: positionMs === undefined ? undefined : Math.round(positionMs) }),
  step: (direction: 'next' | 'previous') => control(direction, { waitForReady: true }),
  readyForSkip: (ifPlaybackSeq: number) => control('readyForSkip', { ifPlaybackSeq }),
  setTrack: ({ addedBy: _addedBy, queueEntryId: _queueEntryId, ...track }: PartyTrack, positionMs = 0, isPlaying = true, queueIndex?: number, ifQueueSeq?: number) =>
    control('setTrack', { track, positionMs: Math.round(positionMs), isPlaying, queueIndex, ifQueueSeq }),
  setQueue: (queue: PartyTrack[], index: number, ifQueueSeq?: number, ifPlaybackSeq?: number) =>
    sendQueue(queue, index, { ifQueueSeq, ifPlaybackSeq }),
  startQueue: (queue: PartyTrack[], index: number, positionMs = 0, isPlaying = true, ifQueueSeq?: number, ifPlaybackSeq?: number) => {
    const state = useParty.getState();
    positionMs = Math.round(positionMs);
    if (state.supportsQueueStart) {
      sendQueue(queue, index, { startPlayback: true, positionMs, isPlaying, ifQueueSeq, ifPlaybackSeq });
    } else {
      // Older servers need the track first so their queue replacement aligns to it.
      party.setTrack(queue[index]!, positionMs, isPlaying);
      sendQueue(queue, index);
    }
  },
  queueAdd: (tracks: PartyTrack[], playNext = false, ifPlaybackSeq?: number) => {
    const frame = { type: 'control', action: 'queueAdd', tracks, playNext, ifPlaybackSeq };
    if (new TextEncoder().encode(JSON.stringify(frame)).length > useParty.getState().maxControlBytes) {
      tracks = tracks.map((track) => ({ ...track, thumbnailUrl: null }));
    }
    control('queueAdd', { tracks, playNext, ifPlaybackSeq });
  },
  queueRemove: (index: number, ifQueueSeq: number) => control('queueRemove', { index, ifQueueSeq }),
  queueClear: (ifQueueSeq: number) => control('queueClear', { manualOnly: true, ifQueueSeq }),
  queueMove: (fromIndex: number, toIndex: number, videoId?: string, ifQueueSeq?: number) =>
    control('queueMove', { fromIndex, toIndex, videoId, ifQueueSeq }),
  requestSong: ({ addedBy: _addedBy, queueEntryId: _queueEntryId, ...track }: PartyTrack) => {
    if (!canRequestSongs(useParty.getState())) return;
    useParty.setState({ error: null, songRequestResult: null });
    sendControl('requestSong', { track });
  },
  reviewSongRequest: (requestId: number, approved: boolean) => {
    const state = useParty.getState();
    if (!state.supportsSongRequests || !state.you?.isHost) return;
    useParty.setState({ error: null });
    sendControl(approved ? 'approveSongRequest' : 'dismissSongRequest', { requestId });
  },
  setMaxMembers: (maxMembers: number) => control('setMaxMembers', { maxMembers }),
  kick: (memberId: string) => control('kick', { memberId }),
  setAutoplay: (enabled: boolean) => control('setAutoplay', { enabled }),
  setHostOnlyControl: (enabled: boolean) => control('setHostOnlyControl', { enabled }),
};

// ---- The playhead ------------------------------------------------------------------

/**
 * Where this device should be in the current track, right now, in ms; null
 * without a track. Before the first pong it's the server's own reading at send
 * time: a starting point, not a thing to seek to (wait for clockSynced).
 */
export function partyPositionMs(): number | null {
  const { playback } = useParty.getState();
  const track = playback.track;
  if (!track) return null;
  if (!playback.isPlaying) return playback.positionMs;
  const serverNow = clock.serverNowMs();
  if (serverNow === null) return playback.effectivePositionMs;
  const position = playback.positionMs + Math.max(0, serverNow - playback.anchorMs);
  return track.durationMs ? Math.min(position, track.durationMs) : position;
}

/** How far ahead the party's next resume is scheduled (the play lead), or 0 if it's under way. */
export function msUntilStart(): number {
  const { playback } = useParty.getState();
  if (!playback.isPlaying) return 0;
  const serverNow = clock.serverNowMs();
  return serverNow === null ? 0 : Math.max(0, playback.anchorMs - serverNow);
}

// ---- The socket ----------------------------------------------------------------------

let loopId = 0;
let timers: ReturnType<typeof setTimeout>[] = [];

function clearTimers() {
  timers.forEach(clearTimeout);
  timers = [];
}

function disconnect(): void {
  loopId++;
  clearTimers();
  const s = socket;
  socket = null;
  if (s && s.readyState <= WebSocket.OPEN) s.close(1000, 'left');
}

/** Connect, pump frames until the socket goes, back off with jitter, go round again. */
function connect(): void {
  disconnect();
  const id = ++loopId;
  let backoff = 1000;
  let failures = 0;

  const open = () => {
    const { code } = useParty.getState();
    if (id !== loopId || !code || !token || !server) return;
    useParty.setState({ connection: 'connecting' });
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${server.replace(/^http/, 'ws')}/ws/parties/${code}`, ['bitchord.v1', `bitchord.token.${token}`]);
    } catch {
      useParty.setState({ connection: 'offline', error: 'Couldn’t open the party connection. Check the server address.' });
      return;
    }
    socket = ws;
    let welcomed = false;
    const handshakeTimeout = setTimeout(() => ws.close(), 10_000);
    timers.push(handshakeTimeout);
    ws.onmessage = (event) => {
      if (id !== loopId || socket !== ws) return;
      onFrame(String(event.data));
      if (welcomed || socket !== ws || useParty.getState().connection !== 'live') return;
      welcomed = true;
      clearTimeout(handshakeTimeout);
      failures = 0;
      backoff = 1000;
      // A burst on arrival makes the first seconds accurate, then a trickle keeps up with drift.
      for (let i = 0; i < 4; i++) timers.push(setTimeout(ping, i * 300));
      timers.push(setInterval(ping, PING_INTERVAL_MS) as unknown as ReturnType<typeof setTimeout>);
      timers.push(setInterval(report, REPORT_INTERVAL_MS) as unknown as ReturnType<typeof setTimeout>);
    };
    ws.onclose = (event) => {
      if (id !== loopId || socket !== ws) return;
      socket = null;
      clearTimers();
      clock.reset();
      useParty.setState({
        connection: 'connecting',
        clockSynced: false,
        ...(event.code === 1009 && { error: 'The party server refused a large update. Try fewer tracks.' }),
      });
      if (!welcomed && ++failures >= CHECK_AFTER_FAILURES) {
        failures = 0;
        void checkMembership(id);
      }
      const wait = backoff / 2 + Math.random() * (backoff + 1);
      backoff = Math.min(backoff * 2, 30_000);
      timers.push(setTimeout(open, wait));
    };
  };
  open();
}

/**
 * A browser can't read why a handshake failed, so after a few failed opens
 * the server is asked whether this membership still exists. A party the
 * server has forgotten (a restart, a sweep) is left rather than redialled forever.
 */
async function checkMembership(id: number): Promise<void> {
  const { code } = useParty.getState();
  const held = token;
  const base = server;
  if (!code || !held || !base) return;
  try {
    const response = await fetch(`${base}/api/parties/${code}`, { headers: { Authorization: `Bearer ${held}` } });
    if (response.status === 401 || response.status === 404) {
      const why = await errorOf(response);
      if (id !== loopId || held !== token || useParty.getState().connection === 'live') return;
      void leaveParty();
      useParty.setState({ error: why.status === 404 ? 'That party has ended.' : why.message });
    }
  } catch {
    // Unreachable: keep trying.
  }
}

function ping(): void {
  send({ type: 'ping', clientMs: clock.nowMs() });
}

function report(): void {
  const position = partyPositionMs();
  if (position === null) return;
  send({ type: 'report', positionMs: Math.round(position), isPlaying: useParty.getState().playback.isPlaying });
}

function recordActivity(entry: PartyActivity): void {
  useParty.setState((s) => ({ activity: [entry, ...s.activity].slice(0, ACTIVITY_LIMIT) }));
}

function onFrame(text: string): void {
  const received = clock.nowMs();
  let frame: Record<string, unknown>;
  try {
    frame = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return;
  }
  if (!frame || typeof frame !== 'object') return;
  const state = useParty.getState();
  switch (frame.type) {
    case 'welcome': {
      if (!frame.party) return;
      const party = snapshotOf(frame.party as never);
      useParty.setState({
        code: party.code || state.code,
        you: frame.you ? memberOf(frame.you as never) : state.you,
        members: party.members,
        maxMembers: party.maxMembers,
        hostOnlyControl: party.hostOnlyControl,
        playback: party.playback,
        // The one message that always carries the queue: a new arrival has no other way to learn it.
        queue: party.queue,
        songRequests: party.songRequests,
        connection: 'live',
        supportsQueueStart: frame.supportsQueueStart === true,
        supportsSongRequests: frame.supportsSongRequests === true,
        maxControlBytes: typeof frame.maxControlBytes === 'number' && frame.maxControlBytes > 0
          ? frame.maxControlBytes
          : DEFAULT_CONTROL_BYTES,
        error: null,
      });
      break;
    }
    case 'pong': {
      const sentAt = Number(frame.clientMs);
      const serverMs = Number(frame.serverMs);
      if (!Number.isFinite(sentAt) || !Number.isFinite(serverMs)) return;
      clock.record(sentAt, serverMs, received);
      useParty.setState({ clockSynced: clock.synced, roundTripMs: clock.roundTripMs });
      break;
    }
    case 'state': {
      const playback = playbackOf(frame.playback as never);
      // Older than what's applied: two controllers pressing at once settle instead of fighting.
      if (playback.seq < state.playback.seq) return;
      useParty.setState({ playback });
      // A missed queue frame is healed on the next heartbeat rather than lived with.
      if (playback.queueSeq !== useParty.getState().queue.seq) send({ type: 'syncQueue' });
      break;
    }
    case 'queue': {
      const queue = queueOf(frame.queue as never);
      if (queue.seq < state.queue.seq) return;
      useParty.setState({ queue });
      break;
    }
    case 'members': {
      const members = ((frame.members as unknown[]) ?? []).map((m) => memberOf(m as never));
      const maxMembers = typeof frame.maxMembers === 'number' ? frame.maxMembers : state.maxMembers;
      // Absent on an older server: keep what's held, so an upgrade doesn't silently unlock a party.
      const hostOnlyControl = typeof frame.hostOnlyControl === 'boolean' ? frame.hostOnlyControl : state.hostOnlyControl;
      // The only place a promotion is announced.
      const you = (state.you && members.find((m) => m.memberId === state.you!.memberId)) ?? state.you;
      const songRequests = Array.isArray(frame.songRequests) ? songRequestsOf(frame.songRequests) : state.songRequests;
      useParty.setState({ members, maxMembers, hostOnlyControl, you, songRequests });
      break;
    }
    case 'songRequestResult': {
      if (typeof frame.approved !== 'boolean') return;
      const title = typeof frame.title === 'string' ? frame.title : '';
      useParty.setState({ songRequestResult: { title, approved: frame.approved } });
      break;
    }
    case 'activity': {
      const action = typeof frame.action === 'string' ? frame.action : null;
      const by = typeof frame.by === 'string' && frame.by ? frame.by : null;
      if (!action || !by) return;
      recordActivity({ action, by, atMs: typeof frame.atMs === 'number' ? frame.atMs : Date.now(), detail: String(frame.detail ?? '') });
      break;
    }
    case 'error': {
      const reason = String(frame.error ?? '');
      useParty.setState({ error: typeof frame.message === 'string' ? frame.message : reason });
      // Terminal: the party no longer knows this device.
      if (reason === 'bad_token' || reason === 'no_such_party') void leaveParty();
      break;
    }
    case 'bye': {
      if (frame.reason === 'kicked' && state.code) recordKick(state.code);
      const kicked = frame.reason === 'kicked';
      void leaveParty().then(() => kicked && useParty.setState({ error: 'The host removed you from the party.' }));
      break;
    }
  }
}

export function messageOf(error: unknown): string {
  return error instanceof PartyError ? error.message : UNREACHABLE;
}

export const QUEUE_EMPTY = EMPTY_QUEUE;
