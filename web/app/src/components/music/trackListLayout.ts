export type Variant = 'album' | 'playlist';

export const ROW_HEIGHT: Record<Variant, number> = { album: 44, playlist: 48 };
export const cell = 'flex h-full min-w-0 items-center';
// 396 / 274 / 274 / 141 at 1440px (report §14).
export const playlistColumns = 'grid-cols-[minmax(0,36.5fr)_minmax(0,25.25fr)_minmax(0,25.25fr)_minmax(0,13fr)]';
// Artist and album: playlists only, and not below 768px.
export const secondary = `${cell} pe-2.5 max-md:hidden`;
export const tertiary = `${cell} pe-4 max-md:hidden`;
export const rowVariant: Record<Variant, string> = {
  album: 'grid-cols-[minmax(0,1fr)_auto] rounded-row',
  playlist: `${playlistColumns} rounded-[12px] max-md:grid-cols-[minmax(0,1fr)_auto]`,
};

export const time: Record<Variant, string> = {
  album: 'relative justify-end pe-3 type-body tabular-nums',
  playlist: 'relative justify-end pe-[18px] type-body tabular-nums',
};
