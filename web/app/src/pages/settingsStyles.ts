/*
 * Grouped inset rows, the settings idiom the app uses elsewhere: the
 * Extension, Settings, Discord and Listen Together pages.
 */

const rowSize = 'min-h-[calc(var(--settings-row-height)+var(--settings-row-start,0px)+var(--settings-row-end,0px))] px-(--panel-padding) py-1.5 type-body-reduced';
const row = `relative flex items-center justify-between ${rowSize}`;
const integration = `relative grid items-center gap-x-2.5 ${rowSize}`;
const field = 'text-field w-[min(220px,55%)] min-w-0 type-body-reduced';
const rowAction = 'settings-row-action focus-visible:-outline-offset-2';

export const settingsUi = {
  /** The page title and its rows as one column, centred in the page. */
  centered: 'mx-auto max-w-[calc(640px+2*var(--body-gutter))]',
  body: 'mx-(--body-gutter) mb-(--section-gap) max-w-[640px]',
  group: 'settings-group',
  sectionHeader: 'mt-4 mb-2 type-title-1-emphasized first:mt-0',
  footer: 'mx-4 mt-2 type-callout text-secondary',

  row,
  /** A row holding a switch, a select or a field: the whole row is its label. */
  controlRow: `${row} cursor-pointer gap-3`,
  rowText: 'flex flex-col gap-0.5',
  rowDetail: 'type-callout text-secondary',
  value: 'inline-flex items-center gap-1.5 text-right type-body-reduced text-secondary',
  dot: 'size-2 rounded-full bg-green',

  /** Download rows: browser logo, title and detail, chevron. */
  download:
    `relative grid grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-3 px-(--panel-padding) py-2.5 hover:bg-quinary hairline-[52px] ${rowAction}`,
  updateDot: 'size-2.5 justify-self-center rounded-full bg-key',
  downloadText: 'flex min-w-0 flex-col gap-0.5',
  downloadTitle: 'type-title-3-emphasized text-key',
  downloadDetail: 'type-body text-secondary',
  chevron: 'text-tertiary',
  steps: 'mx-4 mt-2.5 list-decimal ps-[18px] type-body-tall text-secondary [&>li+li]:mt-1',

  /** Integration rows: a coloured app-icon square, the name, the state. */
  integration: `${integration} grid-cols-[24px_minmax(0,1fr)_auto]`,
  /** An integration row without the icon square. */
  integrationPlain: `${integration} grid-cols-[minmax(0,1fr)_auto]`,
  integrationIcon: 'grid size-6 place-items-center rounded-[6px] text-white',
  integrationName: 'min-w-0',
  /** Settings: an integration row that opens a page of its own. */
  linkRow: `w-full cursor-pointer text-start hover:bg-quaternary ${rowAction}`,
  /** A row's own action, after its status (Connect, Disconnect). */
  inlineButton: 'compact-action ml-2',
  inlineLink: 'text-key',

  switch: [
    'relative h-[23px] w-[39px] flex-none cursor-pointer appearance-none rounded-pill border border-search-border bg-quaternary transition-[background-color] duration-200 checked:bg-key',
    'after:absolute after:top-0.5 after:left-0.5 after:size-[17px] after:rounded-full after:bg-secondary checked:after:bg-on-accent after:shadow-[0_1px_3px_rgb(0_0_0/0.3)] after:transition-[translate] after:duration-200 checked:after:translate-x-4',
  ].join(' '),
  input: field,
};
