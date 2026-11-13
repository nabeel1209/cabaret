import { SabrStreamingAdapter } from 'googlevideo/sabr-streaming-adapter';
import { buildSabrFormat } from 'googlevideo/utils';
import shaka from 'shaka-player/dist/shaka-player.compiled';
import { Constants, Utils, YT, type Innertube } from 'youtubei.js/web';
import type { Track } from '@/data/music/types';
import { alternativeStreams, flacStreamInfo, type SourceStream } from '../audioSources';
import { useAudioSources, type AudioQuality } from '../sourceSettings';
import { timed, trackLog } from '../trackLog';
import { botguard } from './botguard';
import { ytAuthSnapshot } from '@/extension/useYtAuth';
import { getInnertube, getSignedInnertube } from './innertube';
import { bandwidthOf, selectYouTubeVariant } from './quality';
import {
  CLIENT_ATTEMPTS,
  usesWebPo,
  playerRequest,
  resolvePlayer,
  UnplayableError,
  type PlayerClientName,
  type ResolvedPlayer,
} from './resolver';
import { ShakaPlayerAdapter } from './ShakaPlayerAdapter';

/** What the engine knows about the track it loaded. */
export interface LoadedTrack {
  videoId: string;
  title: string;
  author: string;
  durationSec: number;
  /** Largest first. */
  thumbnails: { url: string; width: number; height: number }[];
  client: PlayerClientName | null;
  /** The audio format actually selected, e.g. "251 opus 140kbps". */
  format: string;
  /** The same, field by field, for stats for nerds. */
  stream: StreamStats;
  loudnessDb: number | null;
}

/** What stats for nerds shows about the audio stream (the phone's NerdStats.Snapshot). */
export interface StreamStats {
  /** "Opus", "AAC". */
  codec: string | null;
  itag: string | null;
  bitrateKbps: number | null;
  sampleRateHz: number | null;
  channels: number | null;
  mode: 'direct' | 'SABR' | 'external';
  source?: string;
  bitDepth?: number;
  lossless?: boolean;
}

/** A music video's picture: a video-only DASH manifest over the same response's direct URLs. */
export interface VideoStream {
  videoId: string;
  manifest: string;
  /** Width over height of the largest rendition, e.g. 16/9. */
  aspect: number;
  /** Every height the response offers, largest first: what the quality switcher lists. */
  heights: number[];
}

/**
 * A square picture is YouTube's art track (a song): the album artwork as a
 * still video. Only a wider picture is a music video worth playing.
 */
const MIN_VIDEO_ASPECT = 1.2;

export class SupersededError extends Error {
  override readonly name = 'SupersededError';
}

/** How long to wait before re-asking after the server sent no media (its backoffs measured 0-2s). */
const RETRY_STREAMING_SECONDS = 2;

/** Waiting longer than this for the first audio means the client's stream isn't going to start. */
const FIRST_AUDIO_TIMEOUT_MS = 15_000;

/**
 * YouTube playback in the browser (prompt §5.2): a player request through
 * YouTube.js, then audio only through Shaka, from the response's direct URLs
 * when it has them (VISIONOS does, and that's what plays; see
 * web/docs/youtube-playback.md) and over SABR through googlevideo otherwise.
 *
 * One engine, one `<audio>` element. Loading a new track supersedes whatever
 * was loading before. A client that fails to stream is excluded for the track
 * and the next one in the walk is tried, at the same position.
 */
export class YouTubeEngine {
  readonly audio: HTMLAudioElement;
  private player: shaka.Player | null = null;
  private attaching: Promise<shaka.Player> | null = null;
  private adapter: SabrStreamingAdapter | null = null;
  private yt: Innertube | null = null;
  private generation = 0;
  private sourceRequest: AbortController | null = null;
  private loading = false;
  private current: { videoId: string; signed: boolean; tried: Set<PlayerClientName> } | null = null;
  private alternative: string | null = null;
  /** The response the playing track streams from, when it has direct URLs; the video picture comes from it too. */
  private direct: ResolvedPlayer | null = null;
  private preferredCodecs: string[];

  /** Raised when a track can't be played at all, after every fallback. */
  onFatal: (videoId: string, message: string, permanent: boolean) => void = () => {};
  /** Raised when the engine moved a track to another client mid-playback. */
  onRecovered: (track: LoadedTrack) => void = () => {};

  constructor(audio: HTMLAudioElement) {
    this.audio = audio;
    // Opus (itag 251) when the browser can decode it in MSE, AAC (140)
    // otherwise, which is Safari: unsupported, but it must not crash.
    const opus = typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/webm; codecs="opus"');
    this.preferredCodecs = opus ? ['opus', 'mp4a'] : ['mp4a'];
  }

  private ensurePlayer(): Promise<shaka.Player> {
    if (this.player) return Promise.resolve(this.player);
    this.attaching ??= this.attachPlayer().finally(() => { this.attaching = null; });
    return this.attaching;
  }

  private async attachPlayer(): Promise<shaka.Player> {
    shaka.polyfill.installAll();
    if (!shaka.Player.isBrowserSupported()) throw new Error('This browser can’t play YouTube streams (no Media Source Extensions)');
    const player = new shaka.Player();
    player.configure({
      manifest: { disableVideo: true, disableText: true, disableThumbnails: true },
      abr: { enabled: false },
      preferredAudioCodecs: this.preferredCodecs,
      // Based on Kira's streaming settings, with one measured change.
      //
      // The SABR server paces delivery and answers requests past what it's
      // willing to send with no media; Shaka treats those as failures. Kira
      // lets Shaka retry them (8 attempts, exponential backoff), but a Shaka
      // retry re-sends the same request object, and googlevideo builds the
      // SABR body once, in a request filter. So every retry replays a stale
      // body: the old player time and the cold-start PO token minted before
      // the real one was ready (measured: retries a minute later still carried
      // the body built at 0.4s). With no Shaka-level retries, the failure
      // callback restarts streaming instead, which builds a fresh request.
      streaming: {
        bufferingGoal: 120,
        rebufferingGoal: 0.01,
        bufferBehind: 300,
        retryParameters: { maxAttempts: 1, baseDelay: 1000, backoffFactor: 1, fuzzFactor: 0.5, timeout: 30_000 },
        // A refusal is handled by moving to the next client (onShakaError);
        // retrying it would only collect more 403s.
        failureCallback: (error: shaka.util.Error) => {
          if (!isRefusal(error)) player.retryStreaming(RETRY_STREAMING_SECONDS);
        },
      },
    });
    await player.attach(this.audio);
    player.addEventListener('error', (event) => this.onShakaError((event as unknown as { detail: shaka.util.Error }).detail));
    this.player = player;
    return player;
  }

  /** Pays the cold costs before the first tap (InnerTubeXResolver.warm): the session, the player script, BotGuard. */
  async warm(): Promise<void> {
    this.yt ??= await getInnertube();
    await botguard.init().catch((error: unknown) => trackLog.w(`BotGuard warm-up failed: ${String(error)}`));
  }

  /**
   * Loads [videoId] and starts it at [startSec]. Resolves once audio is
   * actually flowing; rejects with [UnplayableError] for a settled "no",
   * [SupersededError] if another load replaced this one.
   */
  async load(
    videoId: string,
    { startSec = 0, autoplay = true, recovery, sourceTrack }: {
      startSec?: number;
      autoplay?: boolean;
      recovery?: { signed: boolean; tried: Set<PlayerClientName> };
      sourceTrack?: Track;
    } = {},
  ): Promise<LoadedTrack> {
    const generation = ++this.generation;
    this.sourceRequest?.abort();
    const request = new AbortController();
    this.sourceRequest = request;
    this.loading = true;
    this.current = null;
    this.alternative = null;
    this.direct = null;
    this.audio.pause();
    const preferences = useAudioSources.getState();
    const started = performance.now();
    trackLog.i(`loading at ${startSec.toFixed(1)}s`, videoId);
    try {
      const player = await this.ensurePlayer();
      this.checkCurrent(generation);
      if (sourceTrack) {
        const lookupSignal = AbortSignal.any([request.signal, AbortSignal.timeout(FIRST_AUDIO_TIMEOUT_MS)]);
        for await (const source of alternativeStreams(sourceTrack, preferences, lookupSignal)) {
          this.checkCurrent(generation);
          try {
            const track = await this.startAlternative(player, source, sourceTrack, startSec, autoplay, generation, request.signal);
            this.checkCurrent(generation);
            this.alternative = sourceTrack.videoId;
            return track;
          } catch {
            this.checkCurrent(generation);
            await this.unload(player, generation);
            trackLog.w(`${source.source} audio could not be played; trying the next source`, videoId);
          }
        }
      }
      this.checkCurrent(generation);
      player.configure({ preferredAudioCodecs: this.preferredCodecs });
      this.yt ??= await timed('InnerTube session', videoId, getInnertube);
      this.checkCurrent(generation);
      void botguard.init().catch((error: unknown) => trackLog.w(`BotGuard init failed: ${String(error)}`, videoId));

      const tried = recovery?.tried ?? new Set<PlayerClientName>();
      let lastError: unknown = null;
      let signed = recovery?.signed ?? false;
      let yt = signed ? await timed('signed-in InnerTube session', videoId, getSignedInnertube) : this.yt;
      for (let attempt = 0; attempt < CLIENT_ATTEMPTS; attempt++) {
        let resolved: ResolvedPlayer;
        try {
          resolved = await timed('player request', videoId, () => resolvePlayer(yt, videoId, tried, signed));
        } catch (error) {
          this.checkCurrent(generation);
          // An age gate is a verdict on the visitor, not the track: ask again
          // as the signed-in user, through the extension (prompt §5.3).
          if (!(error instanceof UnplayableError && error.ageGated) || signed || !ytAuthSnapshot().signedIn) {
            throw error instanceof UnplayableError ? error : lastError ?? error;
          }
          trackLog.i('age-restricted; asking again signed in', videoId);
          yt = await timed('signed-in InnerTube session', videoId, getSignedInnertube);
          signed = true;
          tried.clear();
          attempt = -1;
          continue;
        }
        this.checkCurrent(generation);
        try {
          const track = await this.startStream(player, resolved, startSec, autoplay, generation, preferences.quality);
          this.checkCurrent(generation);
          this.current = { videoId, signed, tried };
          trackLog.i(
            `playing via ${track.client}, ${track.format}, first audio after ${Math.round(performance.now() - started)}ms`,
            videoId,
          );
          return track;
        } catch (error) {
          this.checkCurrent(generation);
          if (error instanceof SupersededError) throw error;
          lastError = error;
          trackLog.w(`${resolved.client} streaming failed: ${describe(error)}`, videoId);
        }
      }
      throw lastError instanceof Error ? lastError : new Error('No YouTube client could stream this track');
    } catch (error) {
      if (!(error instanceof SupersededError)) {
        trackLog.e(`load failed: ${describe(error)}`, videoId);
      }
      throw error;
    } finally {
      if (generation === this.generation) this.loading = false;
    }
  }

  private checkCurrent(generation: number) {
    if (generation !== this.generation) throw new SupersededError('Replaced by a newer load');
  }

  private async startAlternative(
    player: shaka.Player,
    source: SourceStream,
    track: Track,
    startSec: number,
    autoplay: boolean,
    generation: number,
    signal: AbortSignal,
  ): Promise<LoadedTrack> {
    await this.unload(player, generation);
    const usesManifest = source.mimeType === 'application/dash+xml' || source.mimeType === 'application/x-mpegurl';
    player.configure({ preferredAudioCodecs: usesManifest ? ['flac', 'fLaC', 'alac', ...this.preferredCodecs] : [] });
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(FIRST_AUDIO_TIMEOUT_MS)]);
    const unload = () => {
      if (generation === this.generation) void player.unload().catch(() => {});
    };
    deadline.addEventListener('abort', unload, { once: true });
    try {
      deadline.throwIfAborted();
      await player.load(source.url, startSec, source.mimeType);
      this.checkCurrent(generation);
      await this.firstAudio(generation, deadline);
      const durationSec = this.audio.duration;
      if (!Number.isFinite(durationSec) || Math.abs(durationSec - source.durationSec) > 3) {
        throw new Error('The stream duration does not match the song.');
      }

      const variant = player.getVariantTracks().find((candidate) => candidate.active);
      const actual = variant ? variantStats(variant) : null;
      const flac = usesManifest ? null : await flacStreamInfo(source.url, deadline);
      deadline.throwIfAborted();
      this.checkCurrent(generation);
      const codec = flac?.codec ?? actual?.codec ?? null;
      const stream: StreamStats = {
        source: source.source,
        mode: 'external',
        codec,
        itag: null,
        bitrateKbps: actual?.bitrateKbps ?? null,
        sampleRateHz: flac?.sampleRateHz ?? actual?.sampleRateHz ?? null,
        channels: flac?.channels ?? actual?.channels ?? null,
        bitDepth: flac?.bitDepth,
        lossless: !!flac || (usesManifest && /^(FLAC|ALAC|PCM)$/.test(codec ?? '')),
      };
      if (autoplay) await this.playAudio(track.videoId);
      deadline.throwIfAborted();
      this.checkCurrent(generation);
      return {
        videoId: track.videoId,
        title: track.title,
        author: track.artists.map((artist) => artist.name).join(', '),
        durationSec,
        thumbnails: [],
        client: null,
        format: [codec, stream.bitrateKbps && `${stream.bitrateKbps}kbps`].filter(Boolean).join(' ') || 'Audio',
        stream,
        loudnessDb: null,
      };
    } finally {
      deadline.removeEventListener('abort', unload);
    }
  }

  private async unload(player: shaka.Player, generation: number): Promise<void> {
    await player.unload();
    this.checkCurrent(generation);
    this.adapter?.dispose();
    this.adapter = null;
    this.direct = null;
  }

  private async playAudio(videoId: string): Promise<void> {
    await this.audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        trackLog.w('autoplay was blocked by the browser; waiting for a tap', videoId);
      } else throw error;
    });
  }

  private async startStream(
    player: shaka.Player,
    resolved: ResolvedPlayer,
    startSec: number,
    autoplay: boolean,
    generation: number,
    quality: AudioQuality,
  ): Promise<LoadedTrack> {
    const { videoId, client, info } = resolved;
    await this.unload(player, generation);

    const direct = hasDirectAudio(info);
    const manifest = direct ? await this.directManifest(resolved) : await this.sabrManifest(player, resolved, generation);
    this.checkCurrent(generation);
    const mode = direct ? 'direct' : 'SABR';

    await timed(`${client} ${mode} load`, videoId, () =>
      player.load(`data:application/dash+xml;base64,${btoa(manifest)}`, startSec, 'application/dash+xml'),
    );
    this.checkCurrent(generation);
    const selected = this.selectAudio(player, quality);
    const format = `${selected.label} ${mode}`;
    if (direct) this.direct = resolved;

    if (autoplay) await this.playAudio(videoId);
    await this.firstAudio(generation);

    const basic = info.basic_info;
    return {
      videoId,
      title: basic.title ?? '',
      author: basic.author ?? '',
      durationSec: basic.duration ?? Math.round(player.seekRange().end),
      thumbnails: [...(basic.thumbnail ?? [])]
        .map((t) => ({ url: t.url, width: t.width, height: t.height }))
        .sort((a, b) => b.width - a.width),
      client,
      format,
      stream: { ...selected.stats, mode, source: 'YouTube Music' },
      loudnessDb: info.player_config?.audio_config?.loudness_db ?? null,
    };
  }

  /**
   * A plain DASH manifest over the response's own audio URLs, which Shaka
   * fetches by byte range. This is how Android plays YouTube: InnerTubeX runs
   * with SABR off and plays the direct URLs a client like VISIONOS returns.
   * YouTube.js deciphers each URL (signature and n parameter) with the player
   * script while rendering the manifest.
   */
  private async directManifest({ videoId, client, info }: ResolvedPlayer): Promise<string> {
    // The SABR adapter's dispose() unregisters Shaka's http(s) schemes
    // outright; put Shaka's own fetch plugin back before a plain load.
    for (const scheme of ['http', 'https']) {
      shaka.net.NetworkingEngine.registerScheme(
        scheme,
        shaka.net.HttpFetchPlugin.parse,
        shaka.net.NetworkingEngine.PluginPriority.FALLBACK,
      );
    }
    // BotGuard clients attach the streaming token to every media URL, as
    // InnerTubeX does on Android (`pot`, bound to the videoId).
    const pot = usesWebPo(client) ? await botguard.mint(videoId) : undefined;
    return info.toDash({
      format_filter: (format) => format.has_video || !format.has_audio,
      url_transformer: (url) => {
        if (pot) url.searchParams.set('pot', pot);
        return url;
      },
      manifest_options: { include_thumbnails: false },
    });
  }

  /**
   * The playing track's picture, if it's a music video: its video-only
   * renditions from the same response, as a DASH manifest for a second,
   * muted player. Null for a song (YouTube's square art track), for a track
   * that streams over SABR, and while nothing is loaded.
   *
   * [height] keeps only the renditions of that height, which is how a picked
   * quality is held: Shaka would otherwise drop every codec but the preferred
   * one (StreamUtils.chooseCodecsAndFilterManifest), and YouTube's H.264
   * ladder stops at 1080p, so 1440p and 2160p are only reachable with the
   * manifest cut down to them.
   */
  async videoStream(height: number | null = null): Promise<VideoStream | null> {
    const resolved = this.direct;
    if (!resolved) return null;
    const { videoId, client, info } = resolved;
    const pictures = (info.streaming_data?.adaptive_formats ?? []).filter(
      (f) => f.has_video && !f.has_audio && f.width && f.height && (f.url || f.signature_cipher || f.cipher),
    );
    const largest = pictures.sort((a, b) => b.width! * b.height! - a.width! * a.height!)[0];
    if (!largest || largest.width! / largest.height! < MIN_VIDEO_ASPECT) return null;
    const heights = [...new Set(pictures.map((f) => f.height!))].sort((a, b) => b - a);
    const wanted = height !== null && heights.includes(height) ? height : null;
    const pot = usesWebPo(client) ? await botguard.mint(videoId) : undefined;
    const manifest = await info.toDash({
      // YouTube.js drops the formats this returns true for.
      format_filter: (format) => !format.has_video || format.has_audio || (wanted !== null && format.height !== wanted),
      url_transformer: (url) => {
        if (pot) url.searchParams.set('pot', pot);
        return url;
      },
      manifest_options: { include_thumbnails: false },
    });
    return { videoId, manifest, aspect: largest.width! / largest.height!, heights };
  }

  /** The SABR session: googlevideo's adapter in front of Shaka (Kira, googlevideo's example). */
  private async sabrManifest(player: shaka.Player, { videoId, client, info, yt }: ResolvedPlayer, generation: number): Promise<string> {
    const streaming = info.streaming_data!;
    const sessionClient = yt.session.context.client;
    // Kira and googlevideo's example describe the session's own client here.
    const adapter = new SabrStreamingAdapter({
      playerAdapter: new ShakaPlayerAdapter(),
      clientInfo: {
        osName: sessionClient.osName,
        osVersion: sessionClient.osVersion,
        clientName: parseInt(Constants.CLIENT_NAME_IDS[sessionClient.clientName as keyof typeof Constants.CLIENT_NAME_IDS]),
        clientVersion: sessionClient.clientVersion,
      },
    });

    // The GVS token is bound to the videoId. A cold-start token answers at
    // once and the real one is minted in the background, so a VOD never
    // waits on BotGuard (Kira).
    const coldStart = await botguard.coldStartToken(videoId);
    let webPoToken: string | undefined;
    let minting = false;
    adapter.onMintPoToken(async () => {
      if (!webPoToken && !minting) {
        minting = true;
        void botguard.mint(videoId).then((token) => {
          webPoToken = token;
          minting = false;
        });
      }
      return webPoToken ?? coldStart;
    });

    adapter.onReloadPlayerResponse(async (reloadContext) => {
      trackLog.d(`SABR asked for a fresh player response (${client})`, videoId);
      const response = await playerRequest(yt, videoId, client, reloadContext);
      const reloaded = new YT.VideoInfo([response], yt.actions, Utils.generateRandomString(16));
      adapter.setStreamingURL(await yt.session.player!.decipher(reloaded.streaming_data?.server_abr_streaming_url));
      adapter.setUstreamerConfig(
        (reloaded.player_config ?? info.player_config)?.media_common_config.media_ustreamer_request_config
          ?.video_playback_ustreamer_config,
      );
    });

    this.checkCurrent(generation);
    adapter.attach(player);
    this.adapter = adapter;

    adapter.setStreamingURL(await yt.session.player!.decipher(streaming.server_abr_streaming_url));
    adapter.setUstreamerConfig(info.player_config?.media_common_config.media_ustreamer_request_config?.video_playback_ustreamer_config);
    adapter.setServerAbrFormats(streaming.adaptive_formats.map(buildSabrFormat));

    return info.toDash({
      manifest_options: { is_sabr: true, captions_format: 'vtt', include_thumbnails: false },
    });
  }

  private selectAudio(player: shaka.Player, quality: AudioQuality): { label: string; stats: Omit<StreamStats, 'mode'> } {
    const track = selectYouTubeVariant(player.getVariantTracks(), this.preferredCodecs, quality);
    if (!track) return { label: 'unknown', stats: { codec: null, itag: null, bitrateKbps: null, sampleRateHz: null, channels: null } };
    if (!track.active) player.selectVariantTrack(track, true);
    const stats = variantStats(track);
    return { label: `${stats.itag ?? ''} ${stats.codec ?? ''} ${stats.bitrateKbps ?? '?'}kbps`.trim(), stats };
  }

  /** Resolves once the element has data to play, or rejects after the timeout. */
  private firstAudio(generation: number, signal?: AbortSignal): Promise<void> {
    const audio = this.audio;
    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        audio.removeEventListener('canplay', done);
        audio.removeEventListener('error', failed);
        signal?.removeEventListener('abort', aborted);
      };
      const done = () => {
        cleanup();
        if (generation !== this.generation) reject(new SupersededError('Replaced by a newer load'));
        else resolve();
      };
      const failed = () => {
        cleanup();
        reject(new Error('The browser could not decode the audio stream.'));
      };
      const aborted = () => {
        cleanup();
        reject(signal?.reason);
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`no audio within ${FIRST_AUDIO_TIMEOUT_MS / 1000}s`));
      }, FIRST_AUDIO_TIMEOUT_MS);
      if (signal?.aborted) { aborted(); return; }
      audio.addEventListener('canplay', done);
      audio.addEventListener('error', failed);
      signal?.addEventListener('abort', aborted, { once: true });
    });
  }

  /**
   * After the track started: if googlevideo refused this client (HTTP 401/403,
   * or stream protection saying a token is required), exclude it and pick the
   * track up on the next client where it stopped. Anything else is the
   * server's pacing or a transient failure, which the failure callback retries.
   */
  private onShakaError(error: shaka.util.Error) {
    const current = this.current;
    const alternative = this.alternative;
    const line = `Shaka error ${error.code} (severity ${error.severity}): ${describe(error)}`;
    if (!alternative && !isRefusal(error)) {
      trackLog.d(line, current?.videoId ?? null);
      return;
    }
    const videoId = alternative ?? current?.videoId;
    trackLog.w(line, videoId ?? null);
    if (this.loading || !videoId || error.severity !== shaka.util.Error.Severity.CRITICAL) return;
    // Recover once per track and client; later errors from the same stream are echoes.
    const resumeAt = this.audio.currentTime;
    const wasPlaying = !this.audio.paused;
    const generation = this.generation + 1;
    this.load(videoId, { startSec: resumeAt, autoplay: wasPlaying, recovery: current ?? undefined })
      .then((track) => { if (generation === this.generation) this.onRecovered(track); })
      .catch((failure: unknown) => {
        if (generation !== this.generation || failure instanceof SupersededError) return;
        void this.stop().catch(() => {});
        this.onFatal(videoId, describe(failure), failure instanceof UnplayableError);
      });
  }

  async stop(): Promise<void> {
    this.generation++;
    this.sourceRequest?.abort();
    this.sourceRequest = null;
    this.loading = false;
    this.current = null;
    this.alternative = null;
    this.direct = null;
    this.adapter?.dispose();
    this.adapter = null;
    await this.player?.unload();
  }
}

function variantStats(track: shaka.extern.Track): Omit<StreamStats, 'mode'> {
  return {
    codec: codecName(track.audioCodec),
    itag: (track.originalAudioId ?? '').split('-')[0] || null,
    bitrateKbps: Math.round(bandwidthOf(track) / 1000) || null,
    sampleRateHz: track.audioSamplingRate ?? null,
    channels: track.channelsCount ?? null,
  };
}

/** The codec under its usual name rather than its RFC 6381 string (the phone's codecLabel). */
function codecName(codec: string | null): string | null {
  if (!codec) return null;
  codec = codec.toLowerCase();
  if (codec.startsWith('flac')) return 'FLAC';
  if (codec.startsWith('alac')) return 'ALAC';
  if (codec.startsWith('pcm')) return 'PCM';
  if (codec.startsWith('opus')) return 'Opus';
  if (codec.startsWith('mp4a')) return 'AAC';
  if (codec.startsWith('ec-3')) return 'E-AC-3';
  if (codec.startsWith('ac-3')) return 'AC-3';
  return codec.toUpperCase();
}

/** Whether the response carries audio URLs to fetch directly (VISIONOS does; the web clients only offer SABR). */
function hasDirectAudio(info: YT.VideoInfo): boolean {
  return !!info.streaming_data?.adaptive_formats.some((f) => f.has_audio && !f.has_video && (f.url || f.signature_cipher || f.cipher));
}

/** googlevideo saying no to this client, as opposed to pacing or a network blip. */
function isRefusal(error: shaka.util.Error): boolean {
  const status = error.data?.[1];
  if (error.code === shaka.util.Error.Code.BAD_HTTP_STATUS && (status === 401 || status === 403)) return true;
  // The adapter's "Server streaming error": stream protection status 3, a token is required.
  return error.code === shaka.util.Error.Code.HTTP_ERROR && error.data?.[0] === 'Server streaming error';
}

function describe(error: unknown): string {
  if (error instanceof shaka.util.Error) {
    const detail = error.data?.[1];
    const status = typeof detail === 'number' ? ` HTTP ${detail}` : detail instanceof Error ? ` (${detail.message})` : '';
    const uri = typeof error.data?.[0] === 'string' ? ` ${error.data[0].slice(0, 80)}` : '';
    return `Shaka ${error.code}${status}${uri}`;
  }
  return error instanceof Error ? error.message : String(error);
}
