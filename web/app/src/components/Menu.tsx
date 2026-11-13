import { Check } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export type MenuPlacement = 'above-start' | 'above-end' | 'below-end';

interface MenuOrigin {
  anchor: HTMLElement;
  point?: { x: number; y: number };
  returnFocus?: HTMLElement;
}

/** Shared by the options button and the surrounding item, if it has one. */
export function useMenuTrigger() {
  const [origin, setOrigin] = useState<MenuOrigin | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOrigin(null), []);
  const ref = useCallback((element: HTMLButtonElement | null) => {
    button.current = element;
    if (!element) close();
  }, [close]);

  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    if (event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    const focused = document.activeElement;
    const returnFocus = focused instanceof HTMLElement && event.currentTarget.contains(focused)
      ? focused
      : undefined;
    setOrigin({
      anchor: button.current ?? event.currentTarget,
      point: event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined,
      returnFocus,
    });
  };

  const trigger = {
    ref,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': origin !== null,
    onContextMenu,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      event.stopPropagation();
      const anchor = event.currentTarget;
      setOrigin((previous) => (previous ? null : { anchor }));
    },
  };

  return { origin, close, trigger, onContextMenu };
}

interface MenuProps extends MenuOrigin {
  placement?: MenuPlacement;
  onClose: () => void;
  label: string;
  /** At least as wide as the anchor (a pop-up button's menu). */
  matchWidth?: boolean;
  children: ReactNode;
}

/**
 * Apple's contextual menu (report §8): a glass panel, 185px minimum, 13px
 * items, hairline separators, red for destructive items. Closes on Escape, a
 * click outside, or a scroll of the page under it.
 */
export function Menu({ anchor, point, returnFocus = anchor, placement = 'below-end', onClose, label, matchWidth, children }: MenuProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<React.CSSProperties>({ visibility: 'hidden' });
  const positioned = position.visibility !== 'hidden';

  useLayoutEffect(() => {
    if (point && panel.current) {
      const element = panel.current;
      const positionAtPointer = () => {
        const inset = 8;
        const width = document.documentElement.clientWidth;
        const height = window.innerHeight;
        const left = point.x + element.offsetWidth <= width - inset ? point.x : point.x - element.offsetWidth;
        const top = point.y + element.offsetHeight <= height - inset ? point.y : point.y - element.offsetHeight;
        setPosition({
          left: Math.max(inset, Math.min(left, width - element.offsetWidth - inset)),
          top: Math.max(inset, Math.min(top, height - element.offsetHeight - inset)),
          maxHeight: height - 2 * inset,
        });
      };
      positionAtPointer();
      const observer = new ResizeObserver(positionAtPointer);
      observer.observe(element);
      return () => observer.disconnect();
    }
    const rect = anchor.getBoundingClientRect();
    const gap = 6;
    const width = matchWidth ? { minWidth: rect.width } : {};
    const above = { bottom: window.innerHeight - rect.top + gap, maxHeight: rect.top - 2 * gap, ...width };
    setPosition(
      placement === 'above-start'
        ? { left: Math.max(8, rect.left), ...above }
        : placement === 'above-end'
          ? { right: Math.max(8, window.innerWidth - rect.right), ...above }
          : {
              right: Math.max(8, window.innerWidth - rect.right),
              top: rect.bottom + gap,
              maxHeight: window.innerHeight - rect.bottom - 2 * gap,
              ...width,
            },
    );
  }, [anchor, point, placement, matchWidth]);

  useLayoutEffect(() => {
    if (positioned) panel.current?.querySelector<HTMLElement>('[role^="menuitem"]:not(:disabled)')?.focus({ preventScroll: true });
  }, [anchor, point, positioned]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        returnFocus.focus({ preventScroll: true });
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = [...(panel.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled)') ?? [])];
        const index = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
        items[(next + items.length) % items.length]?.focus();
      }
    };
    const onScroll = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) onClose();
    };
    const closeOutside = (event: Event) => {
      const target = event.target as Node;
      if (panel.current?.contains(target) || anchor.contains(target)) return;
      // A click dismisses the menu without activating a control underneath it.
      // A right-click can open another item's menu in the same gesture.
      if (event.type === 'click') {
        event.preventDefault();
        event.stopPropagation();
      }
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('click', closeOutside, true);
    document.addEventListener('contextmenu', closeOutside, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('scroll', onScroll, true);
      document.removeEventListener('click', closeOutside, true);
      document.removeEventListener('contextmenu', closeOutside, true);
      window.removeEventListener('resize', onClose);
    };
  }, [anchor, onClose, returnFocus]);

  return createPortal(
    <div
      ref={panel}
      // Apple's amp-contextual-menu (report §8).
      className="fixed z-(--z-contextual-menus) max-w-[min(300px,calc(100vw-16px))] min-w-[min(185px,calc(100vw-16px))] animate-menu-in overflow-y-auto rounded-[10px] bg-thick-material p-[5px] shadow-[0_0_0_0.5px_var(--vibrantDivider),0_10px_40px_var(--glassMaterialShadowColor)] [backdrop-filter:saturate(2.2)_blur(32px)]"
      style={position}
      role="menu"
      aria-label={label}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

interface MenuItemProps {
  onSelect: () => void;
  icon?: ReactNode;
  /** Shows a checkmark (a radio-style choice); null leaves the space empty. */
  checked?: boolean | null;
  destructive?: boolean;
  disabled?: boolean;
  /** Extra text at the trailing edge. */
  trailing?: ReactNode;
  children: ReactNode;
}

export function MenuItem({ onSelect, icon, checked, destructive, disabled, trailing, children }: MenuItemProps) {
  return (
    <button
      className="flex min-h-7 w-full items-center gap-2 rounded-[5px] px-2 py-1 text-start type-body text-primary enabled:hover:bg-quinary focus-visible:bg-quinary disabled:text-tertiary data-destructive:text-destructive"
      role={checked === undefined ? 'menuitem' : 'menuitemradio'}
      aria-checked={checked === undefined ? undefined : !!checked}
      data-destructive={destructive || undefined}
      disabled={disabled}
      onClick={onSelect}
    >
      {checked !== undefined && <span className="inline-grid w-3.5 flex-none place-items-center text-key">{checked && <Check size={14} strokeWidth={2.6} />}</span>}
      {icon && <span className="inline-grid w-5 flex-none place-items-center text-secondary">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {trailing && <span className="flex-none text-secondary">{trailing}</span>}
    </button>
  );
}

export function MenuSeparator() {
  return <div className="mx-2 my-[5px] border-t-[0.5px] border-t-vibrant-divider" role="separator" />;
}

/** A non-interactive heading inside a menu. */
export function MenuHeader({ children }: { children: ReactNode }) {
  return <div className="px-2 pt-1.5 pb-1 type-subhead-emphasized text-secondary">{children}</div>;
}
