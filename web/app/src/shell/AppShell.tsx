import { lazy, Suspense, useEffect } from 'react';
import { resumeSession } from '@/party/listenTogether';
import { startPartySync } from '@/party/partySync';
import { useDiscordPresence } from '@/playback/discordPresence';
import { startHistoryReporting } from '@/playback/historyReporting';
import { startLivePresence } from '@/playback/livePresence';
import { matchPath, Outlet, useLocation } from 'react-router';
import { PrefetchLink } from '@/components/PrefetchLink';
import { config } from '@/config';
import { useExtension } from '@/extension/useExtension';
import { isMobileBrowser } from '@/lib/platform';
import { useUi } from '@/state/ui';
import { isWatchPath, savedWatchSession, WATCH_PATH, watchCode } from '@/watch/room';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { Banner, bannerButtonClass } from './Banner';
import { MobileTopBar } from './MobileTopBar';
import { PlayerBar } from './PlayerBar';
import { SidePanel } from './SidePanel';
import { Sidebar } from './Sidebar';

const mobile = isMobileBrowser();

// It carries am-lyrics; loaded the first time it opens, as the side panel's lyrics are.
const FullScreenPlayer = lazy(() => import('./FullScreenPlayer').then((m) => ({ default: m.FullScreenPlayer })));

/**
 * The app frame (report §1): glass sidebar, the scrolling page, the floating
 * player pill, the side panel, and the bottom band when there is one.
 */
export function AppShell() {
  const { pathname } = useLocation();
  const onWatchPage = isWatchPath(pathname);
  const roomCode = matchPath(`${WATCH_PATH}/:code`, pathname)?.params.code;
  const watching = !!roomCode && watchCode(roomCode) === savedWatchSession()?.code;
  useKeyboardShortcuts(!watching);
  useDiscordPresence();
  // Listen Together: pick a party back up after a reload, and keep the player in step with it.
  useEffect(() => {
    const stop = startPartySync();
    resumeSession();
    return stop;
  }, []);
  // Plays into the account's YouTube Music history (Settings › Share Listening Activity).
  useEffect(() => startHistoryReporting(), []);
  // Counts this tab in the "listening now" figure beside the phone and PC apps.
  useEffect(() => startLivePresence(), []);
  const extension = useExtension();
  const bannerDismissed = useUi((s) => s.installBannerDismissed);
  const dismissBanner = useUi((s) => s.dismissInstallBanner);
  const fullScreen = useUi((s) => s.fullScreen);
  const sidebarCollapsed = useUi((s) => s.sidebarCollapsed);
  const sidePanelOpen = useUi((s) => s.sidePanel !== null && !s.fullScreen) && !watching;

  let banner = null;
  if (!onWatchPage && mobile && pathname !== '/home') {
    banner = (
      <Banner
        title="Listen with BitChord for Android"
        detail="The Cabaret extension isn’t available in mobile browsers."
        action={
          <a className={bannerButtonClass} href={config.androidAppUrl} target="_blank" rel="noreferrer">
            Get BitChord for Android
          </a>
        }
      />
    );
  } else if (!onWatchPage && pathname !== '/home' && extension.state === 'missing' && !bannerDismissed) {
    banner = (
      <Banner
        title="Play YouTube Music with Cabaret"
        detail="Install the extension for playback, sign-in, Spotify, and Discord."
        action={
          <PrefetchLink className={bannerButtonClass} to="/extension">
            Get the Extension
          </PrefetchLink>
        }
        onDismiss={dismissBanner}
      />
    );
  }

  return (
    <div className="grid h-full grid-rows-[minmax(0,1fr)_auto]">
      {/* The side panel slides in from beyond the right edge; never let it scroll the page. */}
      <div
        id="app-surface"
        data-sidebar-collapsed={sidebarCollapsed || undefined}
        className="app-surface relative min-h-0 overflow-hidden bg-page transition-colors duration-(--duration-panel) ease-in sm:data-[sidebar-collapsed]:[--web-navigation-width:72px]"
      >
        <Sidebar />
        <MobileTopBar hideQueue={watching} />
        {/* On wide windows the side panel gets its own column beside the scrolling page. */}
        <main
          id="scrollable-page"
          data-side-panel-open={sidePanelOpen || undefined}
          className="absolute inset-0 overflow-x-hidden overflow-y-auto pl-(--web-navigation-width) transition-[right,padding-left] duration-(--duration-panel) ease-panel [scrollbar-gutter:stable] min-[1180px]:data-side-panel-open:right-(--side-panel-width) max-sm:pt-(--mobile-top-bar-height) max-sm:pl-0"
        >
          {/* Clears the floating pill: its height, its offset, and some air. */}
          <div className={`min-h-full ${watching ? 'pb-(--section-gap)' : 'pb-[calc(var(--player-clearance)+var(--section-gap))]'}`}>
            <Outlet />
          </div>
        </main>
        {!watching && <PlayerBar />}
        {!watching && <SidePanel />}
      </div>
      {banner}
      {fullScreen && !watching && (
        <Suspense fallback={null}>
          <FullScreenPlayer />
        </Suspense>
      )}
    </div>
  );
}
