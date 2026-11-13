# BitChord Web design

## Current design

The Live app refinement is the current design for BitChord Web Home. It keeps the deployed app’s collapsible sidebar, standalone BitChord mark, and compact floating player. The redesign focuses on extension setup and the hierarchy of the connected music feed.

| Desktop state | Light | Dark |
| --- | --- | --- |
| First visit | [Figma](https://www.figma.com/design/ffDqPmTR4XcZQpDq9aik0U?node-id=27-192) | [Figma](https://www.figma.com/design/ffDqPmTR4XcZQpDq9aik0U?node-id=27-193) |
| Connected Home | [Figma](https://www.figma.com/design/ffDqPmTR4XcZQpDq9aik0U?node-id=27-194) | [Figma](https://www.figma.com/design/ffDqPmTR4XcZQpDq9aik0U?node-id=27-195) |

The artboards measure 1440 × 1000 px. The sun and moon buttons switch between themes within the same Home state in the Figma prototype. The connected screens use sample music and artwork. The [deployed Home](https://music.beel.my.id/home) was reviewed in its public first-visit state. The [editable card components](https://www.figma.com/design/ffDqPmTR4XcZQpDq9aik0U?node-id=27-196) sit alongside the artboards.

## Shared shell

- **Sidebar.** Put the background-free BitChord mark and wordmark at the top. Keep Search, Home, and New together, with a visible selection background and an accent-colored icon for the current page. Show personal navigation when the corresponding account or feature is available. Keep the extension link, Android app link, and Settings at the bottom.
- **Content.** Align the Home heading, main panel, and shelves to the same edges. Keep the sidebar fixed while the page scrolls. The desktop artboards show a 248 px sidebar, a 1080 px main column, and an appearance button at the upper right. Treat these dimensions as reference sizes and let the content column adapt to the available width.
- **Player.** Center the floating glass pill within the content area. Group shuffle, previous, play/pause, next, and repeat on the left. Put artwork, track details, and seek progress in the center, with Lyrics, Up Next, and Volume on the right. Reserve bottom space so the last shelf remains reachable. The desktop reference is 742 × 70 px with a 35 px radius.

## Home states

### First visit

When the desktop browser extension is missing, show one **Set up BitChord** panel. The left column explains that the extension enables browsing and playing YouTube Music and offers one primary **Get the Extension** button to the existing extension page. Add the short reconnect hint beneath the button. The right column uses the listening-room image as editorial artwork. The player shows **Nothing playing** and the transport is unavailable. On Home, the setup panel replaces the duplicate full-width install banner.

### Connected Home

Use the existing Home feed to surface one featured playlist when it has suitable artwork and playback actions. The feature pairs a wide image with a dark inset panel that keeps the title, description, **Play playlist**, and **View playlist** legible in both themes. Omit the feature when the feed has no suitable item. Treat the piano image and **In the Room** copy as sample content.

Place **Recently Played** directly below the feature when history is available, with artwork, track titles, artist names, and a **View history** link. The artboard shows four cards across at desktop width. Keep the remaining discovery shelves and their existing loading, pagination, and retry behavior. Show real track details and progress in the player whenever a track is active.

## Visual system

Use BitChord’s existing SVG icons and Lucide for interface controls in both themes. Give icon-only controls accessible names and use theme colors for their default, active, and disabled states. Avoid emoji and text glyphs for controls and status indicators.

Use DM Sans throughout, with semibold headings and labels and regular body text. At the desktop reference size, Home is 38 px, the setup heading 45 px, the feature title 35 px, and the shelf heading 27 px. Use rounded corners at three scales: 26–30 px for large panels, 16 px for artwork cards, and fully rounded action buttons. Reserve translucent glass for the shell and setup panel, with a subtle border and a soft blue tint in the page background. Keep the featured playlist’s text on a high-opacity dark surface over the photo.

| Role | Light | Dark |
| --- | --- | --- |
| Page background | `#F3F4F5` | `#171B22` |
| Primary text | `#171D26` | `#F4F6FA` |
| Secondary text | `#4C5868` | `#B3BECF` |
| Main accent | `#2449B5` | `#A7C5FF` |
| Text on main accent | `#FFFFFF` | `#101F3B` |
| Glass surface before opacity | `#FCFDFF` | `#232C3A` |
| Selected navigation background | `#E1E7F4` | `#2C3A51` |

Use cobalt in light mode and ice blue in dark mode for primary actions, active navigation, and playback progress. The standalone logo follows the primary text color. The photo overlay uses ice blue for its primary action in both themes.

## Implementation notes

- [`HomePage.tsx`](web/app/src/pages/HomePage.tsx) owns the setup and connected Home states. Reuse the current feed and library queries, shelf rendering, and track playback actions.
- [`AppShell.tsx`](web/app/src/shell/AppShell.tsx), [`Sidebar.tsx`](web/app/src/shell/Sidebar.tsx), and [`PlayerBar.tsx`](web/app/src/shell/PlayerBar.tsx) provide the shared shell. Keep the existing queue, lyrics, playback, and sidebar behavior while adapting the styling. Reuse the background-free [logo asset](web/app/src/assets/logo-mark.svg).
- [`tokens.css`](web/app/src/styles/tokens.css) and [`appearance.ts`](web/app/src/state/appearance.ts) are the starting points for theme colors and the existing System, Light, and Dark preference.
- The Figma reference covers desktop. For narrow screens, use the existing navigation drawer and mobile playback controls, stack the setup content, and retain the Android app path where the browser cannot run the extension.

## Acceptance checks

- Check first visit and connected Home in both themes. Verify one primary setup action on desktop Home, a working route to the extension page, and the correct player state.
- Check connected Home with and without history or a suitable featured playlist, plus loading, empty, error, and retry states.
- Verify keyboard focus, readable text over glass and imagery, clear pressed and disabled states, and room for the floating player at narrow and wide viewport sizes.
