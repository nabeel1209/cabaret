import { ArrowUpRight, ListMusic, PanelLeftClose, PanelLeftOpen, Settings, Users } from 'lucide-react';
import { useRef } from 'react';
import { MdOutlineExtension } from 'react-icons/md';
import { PrefetchLink, PrefetchNavLink } from '@/components/PrefetchLink';
import { Tooltip } from '@/components/Tooltip';
import { LogoMark } from '@/components/icons/LogoMark';
import {
  AlbumsIcon,
  AllPlaylistsIcon,
  ArtistsIcon,
  HomeIcon,
  MadeForYouIcon,
  NewIcon,
  RecentlyAddedIcon,
  SearchIcon,
  SongsIcon,
  type NavIconProps,
} from '@/components/icons/NavIcons';
import { Artwork } from '@/components/music/Artwork';
import { hrefFor } from '@/components/music/links';
import { config } from '@/config';
import { LIBRARY_SECTIONS, type LibrarySection } from '@/data/music/library';
import { useLibraryPlaylists, useSignedIn } from '@/data/music/queries';
import { useSpotifyPlaylists } from '@/data/spotify/queries';
import { useExtensionUpdate } from '@/extension/useExtensionUpdate';
import { useSpotifySignedIn } from '@/extension/useSpotifyAuth';
import { useUi } from '@/state/ui';
import { AccountButton } from './AccountButton';

interface NavItem {
  to: string;
  label: string;
  Icon: (props: NavIconProps) => React.ReactNode;
}

const PRIMARY: NavItem[] = [
  { to: '/search', label: 'Search', Icon: SearchIcon },
  { to: '/home', label: 'Home', Icon: HomeIcon },
  { to: '/new', label: 'New', Icon: NewIcon },
];

const LIBRARY_ICONS: Record<Exclude<LibrarySection, 'playlists'>, NavItem['Icon']> = {
  recent: RecentlyAddedIcon,
  artists: ArtistsIcon,
  albums: AlbumsIcon,
  songs: SongsIcon,
  'made-for-you': MadeForYouIcon,
};

const LIBRARY: NavItem[] = (Object.keys(LIBRARY_ICONS) as (keyof typeof LIBRARY_ICONS)[]).map((section) => ({
  to: `/library/${section}`,
  label: LIBRARY_SECTIONS[section].title,
  Icon: LIBRARY_ICONS[section],
}));

// A sidebar row; NavLink sets aria-current on the page's own row.
const item =
  'group mb-1 flex h-[42px] items-center gap-2 rounded-nav px-2 type-body-reduced text-secondary hover:bg-quinary focus-visible:bg-quinary aria-[current=page]:bg-nav-selected aria-[current=page]:font-semibold aria-[current=page]:text-primary sidebar-collapsed:justify-center sidebar-collapsed:gap-0';
// Apple's glyphs, drawn at 24px (their 24-unit box), which the user preferred to Apple's own 28px.
const icon = 'inline-grid size-6 flex-none place-items-center text-secondary group-aria-[current=page]:text-key';
const navLabel = 'min-w-0 truncate sidebar-collapsed:sr-only';
// "Library", "Playlists" (report §1: 12px/15px 600, secondary, padding 4px 8px).
const sectionHeader = 'mt-4 px-2 py-1 type-callout-emphasized text-secondary sidebar-collapsed:sr-only';
const list = 'flex flex-col';

function NavList({ items, onNavigate }: { items: NavItem[]; onNavigate: () => void }) {
  return (
    <ul className={list}>
      {items.map(({ to, label, Icon }) => (
        <li key={to}>
          <PrefetchNavLink to={to} className={item} onClick={onNavigate} data-tooltip={label}>
            <Icon size={24} className={icon} />
            <span className={navLabel}>{label}</span>
          </PrefetchNavLink>
        </li>
      ))}
    </ul>
  );
}

function PlaylistLink({ to, title, subtitle, artwork, onNavigate }: {
  to: string;
  title: string;
  subtitle?: string | null;
  artwork: string | null;
  onNavigate: () => void;
}) {
  return (
    <PrefetchNavLink
      to={to}
      className={`${item} min-h-11 sidebar-collapsed:min-h-13`}
      onClick={onNavigate}
      aria-label={title}
      data-tooltip={title}
    >
      <span className="grid size-8 flex-none place-items-center overflow-hidden rounded-[5px] bg-quaternary text-secondary sidebar-collapsed:size-11" aria-hidden="true">
        {artwork ? <Artwork src={artwork} displayWidth={44} /> : <ListMusic size={19} strokeWidth={1.8} />}
      </span>
      <span className="flex min-w-0 flex-col sidebar-collapsed:hidden">
        <span className="truncate">{title}</span>
        {subtitle && <span className="truncate type-callout text-secondary">{subtitle}</span>}
      </span>
    </PrefetchNavLink>
  );
}

/** Library and Playlists (report §1), once YouTube requests are made as the user. */
function LibraryNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useLibraryPlaylists();
  return (
    <div className="sidebar-collapsed:mt-3">
      <h2 className={sectionHeader}>Library</h2>
      <NavList items={LIBRARY} onNavigate={onNavigate} />
      <h2 className={sectionHeader}>Playlists</h2>
      <ul className={list}>
        <li>
          <PrefetchNavLink to="/library/playlists" end className={item} onClick={onNavigate} data-tooltip={LIBRARY_SECTIONS.playlists.title}>
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>{LIBRARY_SECTIONS.playlists.title}</span>
          </PrefetchNavLink>
        </li>
        {playlists.data?.map((playlist) => (
          <li key={playlist.id}>
            <PlaylistLink
              to={hrefFor(playlist) ?? '/library/playlists'}
              title={playlist.title}
              subtitle={playlist.subtitle}
              artwork={playlist.thumbnail}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Spotify's playlists, once the extension can read them as the user (prompt §7.1). */
function SpotifyNav({ onNavigate }: { onNavigate: () => void }) {
  const playlists = useSpotifyPlaylists();
  return (
    <div className="sidebar-collapsed:mt-3">
      <h2 className={sectionHeader}>Spotify</h2>
      <ul className={list}>
        <li>
          <PrefetchNavLink to="/spotify" end className={item} onClick={onNavigate} data-tooltip="All Spotify Playlists">
            <AllPlaylistsIcon size={24} className={icon} />
            <span className={navLabel}>All Spotify Playlists</span>
          </PrefetchNavLink>
        </li>
        {playlists.data?.map((playlist) => (
          <li key={playlist.id}>
            <PlaylistLink
              to={`/spotify/playlist/${encodeURIComponent(playlist.id)}`}
              title={playlist.name}
              subtitle={playlist.owner}
              artwork={playlist.imageUrl}
              onNavigate={onNavigate}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The left glass sidebar (report §1). */
export function Sidebar() {
  const sidebar = useRef<HTMLElement>(null);
  const drawerOpen = useUi((s) => s.drawerOpen);
  const setDrawerOpen = useUi((s) => s.setDrawerOpen);
  const collapsed = useUi((s) => s.sidebarCollapsed);
  const toggleSidebar = useUi((s) => s.toggleSidebar);
  const update = useExtensionUpdate();
  const signedIn = useSignedIn();
  const spotifySignedIn = useSpotifySignedIn();
  const close = () => setDrawerOpen(false);
  const toggleLabel = collapsed ? 'Expand sidebar' : 'Collapse sidebar';

  return (
    <>
      {/* Below 484px the sidebar is a drawer opened from the top bar's menu button. */}
      <nav
        id="main-sidebar"
        ref={sidebar}
        className="absolute inset-y-5 left-5 z-(--z-web-chrome) flex w-[calc(var(--web-navigation-width)-20px)] flex-col overflow-hidden rounded-[22px] glass-material duration-(--duration-panel) ease-panel sm:transition-[width] max-sm:inset-y-3 max-sm:left-3 max-sm:invisible max-sm:w-[min(318px,calc(100vw-24px))] max-sm:-translate-x-[calc(100%+12px)] max-sm:transition-[transform,visibility] max-sm:data-[open=true]:visible max-sm:data-[open=true]:translate-none"
        data-open={drawerOpen}
        aria-label="Main"
      >
        <div className="mt-1 flex h-[58px] shrink-0 items-center justify-between gap-2 pr-3 pl-5 sidebar-collapsed:justify-center sidebar-collapsed:px-2">
          <PrefetchLink to="/home" className="inline-flex min-w-0 items-center gap-2 rounded-[6px] focus-visible:bg-quinary sidebar-collapsed:hidden" aria-label="BitChord, Home" data-tooltip="BitChord Home" onClick={close}>
            {/* White on dark, as Apple's own wordmark; it follows the label colour so it stays visible in light. */}
            <LogoMark size={28} className="text-primary" />
            <span className="truncate type-[700_22px/26px] tracking-[-0.01em]">BitChord</span>
          </PrefetchLink>
          <button
            type="button"
            className="group/sidebar-toggle grid size-9 shrink-0 place-items-center rounded-nav text-secondary hover:bg-quinary hover:text-primary focus-visible:bg-quinary focus-visible:text-primary max-sm:hidden"
            aria-label={toggleLabel}
            aria-expanded={!collapsed}
            aria-controls="main-sidebar"
            data-tooltip={toggleLabel}
            onClick={toggleSidebar}
          >
            {collapsed ? (
              <>
                <span className="flex text-primary group-hover/sidebar-toggle:hidden group-focus-visible/sidebar-toggle:hidden">
                  <LogoMark size={22} />
                </span>
                <PanelLeftOpen size={20} className="hidden group-hover/sidebar-toggle:block group-focus-visible/sidebar-toggle:block" />
              </>
            ) : <PanelLeftClose size={20} />}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto pr-3 pl-5 [scrollbar-width:none] sidebar-collapsed:px-2">
          <NavList items={PRIMARY} onNavigate={close} />
          {signedIn && <LibraryNav onNavigate={close} />}
          {spotifySignedIn && <SpotifyNav onNavigate={close} />}
          {signedIn && <NavList items={[{ to: '/settings/listen-together', label: 'Listen Together', Icon: Users }]} onNavigate={close} />}
        </div>
        <div className="flex flex-col gap-2 pt-3 pr-3 pb-5 pl-5 sidebar-collapsed:px-2">
          <PrefetchNavLink
            to="/extension"
            className={`${item} relative`}
            onClick={close}
            data-tooltip={update.state === 'available' ? `BitChord Extension · Version ${update.latest.version} is available` : 'BitChord Extension'}
          >
            {/* Chrome's own toolbar glyph for extensions (Material "extension"). */}
            <span className={icon}>
              <MdOutlineExtension size={18} />
            </span>
            <span className={navLabel}>BitChord Extension</span>
            {update.state === 'available' && (
              <>
                <span className="ml-auto rounded-[10px] bg-key px-[7px] py-0.5 type-subhead-emphasized text-on-accent sidebar-collapsed:sr-only">
                  Update
                </span>
                <span className="absolute top-1.5 right-2 hidden size-2 rounded-full bg-key sidebar-collapsed:block" aria-hidden="true" />
              </>
            )}
          </PrefetchNavLink>
          <AccountButton />
          <div className="flex items-center justify-between sidebar-collapsed:flex-col sidebar-collapsed:gap-1">
            <a className="inline-flex items-center gap-1 ps-1 type-callout text-primary hover:underline focus-visible:underline sidebar-collapsed:grid sidebar-collapsed:size-9 sidebar-collapsed:place-items-center sidebar-collapsed:rounded-nav sidebar-collapsed:ps-0 sidebar-collapsed:hover:bg-quinary sidebar-collapsed:focus-visible:bg-quinary" href={config.androidAppUrl} target="_blank" rel="noreferrer" data-tooltip="Get the Android app">
              <span className="sidebar-collapsed:sr-only">Get the Android app</span>
              <ArrowUpRight size={14} strokeWidth={2} />
            </a>
            <PrefetchNavLink to="/settings" className="grid size-7 place-items-center rounded-nav text-secondary hover:bg-quinary hover:text-primary focus-visible:bg-quinary aria-[current=page]:bg-quinary aria-[current=page]:text-primary sidebar-collapsed:size-9" aria-label="Settings" data-tooltip="Settings" onClick={close}>
              <Settings size={17} strokeWidth={1.9} />
            </PrefetchNavLink>
          </div>
        </div>
      </nav>
      <Tooltip scope={sidebar} />
      {drawerOpen && <div className="absolute inset-0 z-[calc(var(--z-web-chrome)-1)] hidden bg-scrim max-sm:block" onClick={close} aria-hidden="true" />}
    </>
  );
}
