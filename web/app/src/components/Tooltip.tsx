import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';

/** One tooltip for the elements marked with data-tooltip in a group. */
export function Tooltip({ scope, placement = 'right' }: {
  scope: RefObject<HTMLElement | null>;
  placement?: 'right' | 'above';
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const bubble = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const element = bubble.current;
    if (!anchor || !element) return;
    const { left, right, top, bottom, height } = anchor.getBoundingClientRect();
    if (placement === 'above') {
      element.style.maxWidth = `${Math.min(288, window.innerWidth - 16)}px`;
      const { offsetWidth: width, offsetHeight: bubbleHeight } = element;
      const centered = (left + right - width) / 2;
      element.style.left = `${Math.max(8, Math.min(centered, window.innerWidth - width - 8))}px`;
      element.style.top = `${top >= bubbleHeight + 14 ? top - bubbleHeight - 6 : bottom + 6}px`;
      element.style.visibility = 'visible';
      return;
    }
    const space = window.innerWidth - right - 8;
    if (space < 80) {
      element.style.visibility = 'hidden';
      return;
    }
    element.style.left = `${right}px`;
    element.style.maxWidth = `${Math.min(288, space)}px`;
    const bubbleHeight = element.offsetHeight;
    const centered = top + (height - bubbleHeight) / 2;
    element.style.top = `${Math.max(8, Math.min(centered, window.innerHeight - bubbleHeight - 8))}px`;
    element.style.visibility = 'visible';
  }, [anchor, placement]);

  useEffect(() => {
    const root = scope.current;
    if (!root) return;
    let trigger: HTMLElement | null = null;
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;

    const dismiss = () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      trigger = null;
      setAnchor(null);
    };
    const find = (target: EventTarget | null) => {
      const item = target instanceof Element ? target.closest<HTMLElement>('[data-tooltip]') : null;
      return item && root.contains(item) ? item : null;
    };
    const overBubble = (target: EventTarget | null) =>
      target instanceof Node && bubble.current?.contains(target);
    const show = (item: HTMLElement, delay: number) => {
      clearTimeout(hideTimer);
      if (trigger === item && delay) return;
      dismiss();
      trigger = item;
      if (delay) showTimer = setTimeout(() => setAnchor(item), delay);
      else setAnchor(item);
    };
    const onPointerOver = (event: PointerEvent) => {
      if (event.pointerType === 'touch') return;
      if (overBubble(event.target)) {
        clearTimeout(hideTimer);
        return;
      }
      const item = find(event.target);
      if (item && item !== find(event.relatedTarget)) show(item, 220);
    };
    const onPointerOut = (event: PointerEvent) => {
      if (!trigger || event.pointerType === 'touch') return;
      if (find(event.target) !== trigger && !overBubble(event.target)) return;
      if (find(event.relatedTarget) === trigger || overBubble(event.relatedTarget)) return;
      if (!trigger.matches(':focus-visible')) {
        if (!bubble.current) {
          dismiss();
          return;
        }
        clearTimeout(hideTimer);
        hideTimer = setTimeout(dismiss, 140);
      }
    };
    const onFocus = (event: FocusEvent) => {
      if (!(event.target instanceof HTMLElement) || !event.target.matches(':focus-visible')) return;
      const item = find(event.target) ?? event.target.querySelector<HTMLElement>('[data-tooltip]');
      if (item) show(item, 0);
    };
    const onBlur = (event: FocusEvent) => {
      if (trigger && event.target instanceof HTMLElement && event.target.contains(trigger)) dismiss();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !bubble.current?.offsetHeight) return;
      event.stopPropagation();
      dismiss();
    };
    document.addEventListener('pointerover', onPointerOver);
    document.addEventListener('pointerout', onPointerOut);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    root.addEventListener('focusin', onFocus);
    root.addEventListener('focusout', onBlur);
    root.addEventListener('click', dismiss);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      document.removeEventListener('pointerover', onPointerOver);
      document.removeEventListener('pointerout', onPointerOut);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      root.removeEventListener('focusin', onFocus);
      root.removeEventListener('focusout', onBlur);
      root.removeEventListener('click', dismiss);
    };
  }, [scope]);

  // The triggers already have accessible names, so the bubble is visual only.
  const side = placement === 'right';
  const portal = document.fullscreenElement ?? document.body;
  return anchor && createPortal(
    <div ref={bubble} className={`invisible fixed z-(--z-contextual-menus) w-max ${side ? 'pl-2.5 max-sm:hidden' : ''}`} aria-hidden="true">
      <div className={`relative rounded-[8px] border bg-thick-material px-2.5 py-1.5 type-callout-medium wrap-anywhere text-primary shadow-[0_3px_12px_var(--glassMaterialShadowColor)] ${side ? 'tooltip-with-arrow border-transparent' : 'border-search-border'}`}>
        {side && (
          <svg className="absolute top-1/2 right-full mr-px -translate-y-1/2 overflow-hidden fill-thick-material stroke-search-border" width="7" height="14" viewBox="0 0 7 14">
            <path d="M 8 0 L 1 7 L 8 14" strokeLinejoin="round" />
          </svg>
        )}
        {anchor.dataset.tooltip}
      </div>
    </div>,
    portal,
  );
}
