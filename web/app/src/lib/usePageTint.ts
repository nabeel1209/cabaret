import { useEffect } from 'react';
import type { ArtworkColor } from './artworkColor';

/**
 * Paints the artwork tint behind both the page and its glass panels. The
 * page's text colours are switched in tokens.css by `data-tint`.
 */
export function usePageTint(color: ArtworkColor | null) {
  useEffect(() => {
    const page = document.getElementById('scrollable-page');
    const surface = document.getElementById('app-surface');
    if (!page || !surface || !color) return;
    surface.style.setProperty('--page-tint', color.background);
    page.dataset.tint = color.dark ? 'dark' : 'light';
    return () => {
      surface.style.removeProperty('--page-tint');
      delete page.dataset.tint;
    };
  }, [color]);
}
