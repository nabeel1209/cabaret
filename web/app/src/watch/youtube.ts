export const YOUTUBE_STATE = { ended: 0, playing: 1, paused: 2, buffering: 3, cued: 5 } as const;

export interface YouTubePlayer {
  cueVideoById(options: { videoId: string; startSeconds: number }): void;
  loadVideoById(options: { videoId: string; startSeconds: number }): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  getVideoUrl(): string;
  destroy(): void;
}

type PlayerEvent = { target: YouTubePlayer };
type NumberEvent = PlayerEvent & { data: number };
interface YouTubeAPI {
  Player: new (iframe: HTMLIFrameElement, options: { events: {
    onReady: (event: PlayerEvent) => void;
    onStateChange: (event: NumberEvent) => void;
    onError: (event: NumberEvent) => void;
    onAutoplayBlocked: () => void;
  } }) => YouTubePlayer;
}

const youtubeWindow = window as Window & { YT?: YouTubeAPI; onYouTubeIframeAPIReady?: () => void };
let loading: Promise<YouTubeAPI> | undefined;

export function loadYouTubePlayer(): Promise<YouTubeAPI> {
  if (youtubeWindow.YT?.Player) return Promise.resolve(youtubeWindow.YT);
  if (loading) return loading;

  loading = new Promise<YouTubeAPI>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = youtubeWindow.onYouTubeIframeAPIReady;
    const cleanup = () => {
      window.clearTimeout(timer);
      script.onerror = null;
      if (youtubeWindow.onYouTubeIframeAPIReady === ready) youtubeWindow.onYouTubeIframeAPIReady = previous;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(new Error('The YouTube player couldn’t load.'));
    };
    const ready = () => {
      const api = youtubeWindow.YT;
      if (!api?.Player) return fail();
      cleanup();
      resolve(api);
      previous?.();
    };
    const timer = window.setTimeout(fail, 12_000);
    youtubeWindow.onYouTubeIframeAPIReady = ready;
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = fail;
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function youtubeFrame(videoId: string) {
  const iframe = document.createElement('iframe');
  const url = new URL(`https://www.youtube.com/embed/${videoId}`);
  url.search = new URLSearchParams({ enablejsapi: '1', origin: location.origin, playsinline: '1', autoplay: '0' }).toString();
  iframe.title = 'YouTube video player';
  iframe.allow = 'autoplay; encrypted-media; fullscreen';
  iframe.allowFullscreen = true;
  iframe.referrerPolicy = 'strict-origin-when-cross-origin';
  iframe.src = url.href;
  return iframe;
}

export function youtubePlayerError(code: number) {
  switch (code) {
    case 100: return 'This video is private, removed, or unavailable.';
    case 101:
    case 150: return 'The owner only allows this video to play on YouTube.';
    case 153: return 'YouTube couldn’t verify the page hosting this player.';
    default: return 'YouTube couldn’t play this video here.';
  }
}
