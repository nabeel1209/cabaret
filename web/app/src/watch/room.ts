import { config } from '@/config';
import { ServerClock } from '@/party/clock';
import { cleanCode, sanitizeServerUrl } from '@/party/invite';

export const WATCH_PATH = '/watch-together';
export const watchPath = (code: string) => `${WATCH_PATH}/${code}`;
export function isWatchPath(pathname: string) {
  const path = pathname.toLowerCase();
  return path === WATCH_PATH || path.startsWith(`${WATCH_PATH}/`);
}
export const watchCode = (value: string) => cleanCode(value)?.replace(/O/g, '0').replace(/[IL]/g, '1') ?? null;

const SERVER = sanitizeServerUrl(config.partyServerUrl);
const SESSION_KEY = 'bitchord:watch-session';
const SESSION_REPLACED = 4001;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function youtubeVideoId(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
    let id: string | null = null;
    if (url.hostname === 'youtu.be') id = url.pathname.match(/^\/([^/]+)\/?$/)?.[1] ?? null;
    if (['youtube.com', 'www.youtube.com', 'm.youtube.com'].includes(url.hostname)) {
      id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/shorts\/([^/]+)\/?$/)?.[1] ?? null;
    }
    return id && VIDEO_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

export interface WatchPlayback {
  videoId: string | null;
  status: 'paused' | 'playing' | 'ended';
  positionMs: number;
  anchorMs: number;
  seq: number;
}

interface WatchMember {
  memberId: string;
  displayName: string;
  connected: boolean;
  isHost: boolean;
  joinedAtMs: number;
}

interface WatchSnapshot {
  code: string;
  members: WatchMember[];
  maxMembers: number;
  playback: WatchPlayback;
}

interface Membership {
  code: string;
  token: string;
  you: WatchMember;
  party: WatchSnapshot;
}

type WatchFrame =
  | { type: 'welcome'; you: WatchMember; party: WatchSnapshot }
  | { type: 'members'; members: WatchMember[]; maxMembers: number }
  | { type: 'state'; playback: WatchPlayback }
  | { type: 'pong'; clientMs: number; serverMs: number }
  | { type: 'error'; message: string }
  | { type: 'bye' };

type WatchControl = { action: 'setVideo'; videoId: string }
  | { action: 'play' | 'pause' }
  | { action: 'seek' | 'finish'; positionMs: number };

interface Session { code: string; token: string }
let inMemorySession: Session | undefined;

export function savedWatchSession(): Session | null {
  if (inMemorySession) return inMemorySession;
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null') as (Session & { server?: string }) | null;
    return saved?.server === SERVER && saved?.code && saved.token && watchCode(saved.code) === saved.code ? saved : null;
  } catch {
    return null;
  }
}

function storeSession(session: Session | null) {
  inMemorySession = session ?? undefined;
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, server: SERVER }));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch { /* In-memory membership still works in this tab. */ }
}

class WatchError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request<T>(path = '', init?: RequestInit): Promise<T> {
  if (!SERVER) throw new Error('Watch Together needs a configured party server.');
  let response: Response;
  try {
    response = await fetch(`${SERVER}/api/watch-parties${path}`, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new Error('Couldn’t reach the party server. Try again.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string } | null;
    throw new WatchError(body?.message ?? 'The party server couldn’t open the watch room.', response.status);
  }
  return await response.json() as T;
}

function release(session: Session) {
  return request(`/${session.code}/leave`, {
    method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, keepalive: true,
  }).catch(() => undefined);
}

export async function enterWatchRoom(displayName: string, code: string | null, signal: AbortSignal): Promise<string> {
  const membership = await request<Membership>(code ? `/${code}/join` : '', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName }), signal,
  });
  const session = { code: membership.code, token: membership.token };
  if (signal.aborted) {
    void release(session);
    throw new DOMException('The room request was cancelled.', 'AbortError');
  }
  const previous = savedWatchSession();
  storeSession(session);
  if (previous && previous.token !== session.token) void release(previous);
  return membership.code;
}

export function leaveWatchRoom(session: Session) {
  if (savedWatchSession()?.token === session.token) storeSession(null);
  void release(session);
}

export function watchPositionMs(playback: WatchPlayback, serverNowMs: number | null) {
  return playback.positionMs + (playback.status === 'playing' && serverNowMs !== null
    ? Math.max(0, serverNowMs - playback.anchorMs) : 0);
}

interface WatchRoomState {
  snapshot: WatchSnapshot | null;
  memberId: string | null;
  connection: 'connecting' | 'live' | 'reconnecting' | 'closed';
  clockSynced: boolean;
  pending: boolean;
  error: string | null;
}

const initialState: WatchRoomState = {
  snapshot: null, memberId: null, connection: 'connecting', clockSynced: false, pending: false, error: null,
};

export class WatchRoomConnection {
  readonly clock = new ServerClock();
  private state = initialState;
  private readonly listeners = new Set<() => void>();
  private socket: WebSocket | null = null;
  private pingTimer: number | undefined;
  private retryTimer: number | undefined;
  private commandTimer: number | undefined;
  private welcomeTimer: number | undefined;
  private lifetime: AbortController | null = null;
  private failures = 0;
  private pendingSeq: number | null = null;

  constructor(private readonly session: Session) {}

  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private patch(change: Partial<WatchRoomState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  start() {
    const lifetime = new AbortController();
    this.lifetime = lifetime;
    this.connect(lifetime);
    return () => this.stop();
  }

  stop() {
    this.lifetime?.abort();
    this.lifetime = null;
    window.clearTimeout(this.retryTimer);
    this.clearSocketTimers();
    this.socket?.close();
    this.socket = null;
  }

  private clearSocketTimers() {
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.welcomeTimer);
    this.clearPending();
  }

  private clearPending() {
    window.clearTimeout(this.commandTimer);
    this.pendingSeq = null;
  }

  private send(frame: object) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(frame));
    return true;
  }

  control = (control: WatchControl) => {
    const { snapshot, memberId, connection } = this.state;
    if (!snapshot || connection !== 'live' || this.pendingSeq !== null || !snapshot.members.some((member) => member.memberId === memberId && member.isHost)) return;
    const seq = snapshot.playback.seq;
    if (!this.send({ type: 'control', ...control, ifPlaybackSeq: seq })) return;
    this.pendingSeq = seq;
    this.patch({ pending: true, error: null });
    this.commandTimer = window.setTimeout(() => {
      this.clearPending();
      this.patch({ pending: false, error: 'The room didn’t confirm the change. Try again.' });
      this.send({ type: 'sync' });
    }, 5_000);
  };

  private ping = () => this.send({ type: 'ping', clientMs: this.clock.nowMs() });

  resync = () => {
    this.ping();
    this.send({ type: 'sync' });
  };

  private connect(lifetime: AbortController) {
    if (lifetime.signal.aborted) return;
    if (!SERVER) {
      this.patch({ connection: 'closed', error: 'Watch Together needs a configured party server.' });
      return;
    }
    this.clock.reset();
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${SERVER.replace(/^http/, 'ws')}/ws/watch-parties/${this.session.code}`, [
        'bitchord.v1', `bitchord.token.${this.session.token}`,
      ]);
    } catch {
      void this.reconnect(lifetime);
      return;
    }
    this.socket = socket;
    this.welcomeTimer = window.setTimeout(() => socket.close(), 8_000);
    socket.onmessage = (event) => {
      if (this.socket !== socket || lifetime.signal.aborted) return;
      let frame: WatchFrame;
      try { frame = JSON.parse(event.data as string) as WatchFrame; } catch { return; }
      if (frame && typeof frame === 'object') this.onFrame(frame);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket || lifetime.signal.aborted) return;
      this.socket = null;
      this.clearSocketTimers();
      if (event.code === SESSION_REPLACED) {
        this.closeRoom('This membership is open in another tab.');
        return;
      }
      void this.reconnect(lifetime);
    };
  }

  private async reconnect(lifetime: AbortController) {
    this.patch({ connection: 'reconnecting', clockSynced: false, pending: false, error: null });
    const retry = Math.min(8_000, 500 * 2 ** Math.min(this.failures++, 4));
    try {
      await request(`/${this.session.code}`, {
        headers: { Authorization: `Bearer ${this.session.token}` },
        signal: AbortSignal.any([lifetime.signal, AbortSignal.timeout(5_000)]),
      });
    } catch (error) {
      if (lifetime.signal.aborted) return;
      if (error instanceof WatchError && (error.status === 404 || error.status === 401)) {
        this.closeRoom('This watch room or your membership has expired.');
        return;
      }
    }
    if (!lifetime.signal.aborted) this.retryTimer = window.setTimeout(() => this.connect(lifetime), retry);
  }

  private closeRoom(error: string) {
    if (savedWatchSession()?.token === this.session.token) storeSession(null);
    this.stop();
    this.patch({ connection: 'closed', clockSynced: false, pending: false, error });
  }

  private onFrame(frame: WatchFrame) {
    const snapshot = this.state.snapshot;
    switch (frame.type) {
      case 'welcome':
        if (!frame.party?.playback || !Array.isArray(frame.party.members) || !frame.you) return;
        window.clearTimeout(this.welcomeTimer);
        window.clearInterval(this.pingTimer);
        this.failures = 0;
        this.patch({ snapshot: frame.party, memberId: frame.you.memberId, connection: 'live', error: null });
        this.ping();
        this.pingTimer = window.setInterval(this.ping, 15_000);
        break;
      case 'pong':
        if (!Number.isFinite(frame.clientMs) || !Number.isFinite(frame.serverMs)) return;
        this.clock.record(frame.clientMs, frame.serverMs, this.clock.nowMs());
        if (!this.state.clockSynced) this.patch({ clockSynced: true });
        break;
      case 'state':
        if (!snapshot || !frame.playback || frame.playback.seq <= snapshot.playback.seq) return;
        this.clearPending();
        this.patch({ snapshot: { ...snapshot, playback: frame.playback }, pending: false, error: null });
        break;
      case 'members':
        if (snapshot && Array.isArray(frame.members)) this.patch({ snapshot: { ...snapshot, members: frame.members, maxMembers: frame.maxMembers } });
        break;
      case 'error':
        this.clearPending();
        this.patch({ pending: false, error: frame.message });
        break;
      case 'bye':
        this.closeRoom('You’ve left the watch room.');
        break;
    }
  }
}
