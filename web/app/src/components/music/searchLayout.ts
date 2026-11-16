export const categorySection = 'pt-3';
export const categoryHeading = 'mx-(--body-gutter) type-title-2-emphasized';
export const categoryGrid = 'mx-(--body-gutter) mt-3 mb-8 grid grid-cols-4 gap-5 max-lg:grid-cols-3 max-[607px]:grid-cols-2 max-[607px]:gap-2.5';
export const searchBar = 'sticky top-0 z-[calc(var(--z-default)+5)] flex justify-center px-(--body-gutter) py-3 before:absolute before:inset-0 before:-z-1 before:bg-header-material before:[backdrop-filter:saturate(180%)_blur(20px)]';
export const searchFilterRow = 'mx-(--body-gutter) mb-6 flex flex-wrap gap-2';

export const filters = [
  ['all', 'All'],
  ['songs', 'Songs'],
  ['albums', 'Albums'],
  ['artists', 'Artists'],
  ['playlists', 'Playlists'],
  ['videos', 'Videos'],
] as const;

export const sectionTitle = 'mx-(--body-gutter) mt-3 type-large-title-emphasized';
// Top Results share their layout with the loading placeholders.
export const topGrid =
  'mx-(--body-gutter) mt-2.5 mb-(--section-gap) grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-[607px]:grid-cols-[minmax(0,1fr)] max-[607px]:gap-2';
// The card is a relative box and the play/link layer fills it: a playable
// item's track menu is a sibling over the card's bottom-right corner, because a
// button can't be nested inside the card's own link or button.
export const topCard = 'group/top relative rounded-artwork-md border border-search-border bg-thin-material hover:bg-quinary';
export const topArtworkSize = 72;
export const top =
  'grid min-h-23 w-full grid-cols-[72px_minmax(0,1fr)] items-center gap-x-3 p-2.5 text-left';
export const topMenu =
  'absolute right-2 bottom-2 z-3 grid size-7 place-items-center rounded-full text-key opacity-0 transition-opacity duration-100 ease-in group-hover/top:opacity-100 focus-visible:opacity-100 hover:bg-quinary data-open:opacity-100';
export const topText = 'flex min-w-0 flex-col gap-0.5';

