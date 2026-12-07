// Keep artwork and spacing stable when a detail page replaces its skeleton.
export const detailLayout = 'music-detail mx-(--body-gutter) my-(--section-gap) grid gap-x-(--section-gap) p-(--panel-padding)';
export const detailArtworkWidth = 'w-44 max-lg:w-36 max-md:w-[min(196px,58vw)]';
export const detailHeaderLayout = `${detailLayout} grid-cols-[auto_minmax(0,1fr)] grid-rows-[auto_1fr_auto] [grid-template-areas:'artwork_headings'_'artwork_description'_'artwork_actions'] max-md:grid-cols-[1fr] max-md:grid-rows-[auto] max-md:justify-items-center max-md:text-center max-md:[grid-template-areas:'artwork'_'headings'_'actions'_'description']`;
export const detailHeadings = 'flex min-w-0 flex-col justify-center [grid-area:headings] max-md:items-center max-md:pt-3';
export const detailActions = 'mt-3.5 flex flex-wrap items-center gap-2 self-end [grid-area:actions]';
