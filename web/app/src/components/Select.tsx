import { ChevronsUpDown } from 'lucide-react';
import { Menu, MenuItem, useMenuTrigger } from './Menu';

export interface SelectOption<T> {
  value: T;
  label: string;
}

interface SelectProps<T> {
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
  /** Names the menu for assistive tech, e.g. "Crossfade". */
  label: string;
}

/**
 * Apple's pop-up button (the macOS settings idiom): the current choice and a
 * ⌃⌄ glyph, opening the app's own contextual menu with a checkmark on it.
 * Replaces the native <select>, whose list Windows draws white-on-light
 * against the dark theme, in the system font, unreadable.
 *
 * Inside a settings row's <label>, a click anywhere on the row opens it.
 */
export function Select<T extends string | number>({ value, options, onChange, label }: SelectProps<T>) {
  const { origin, close, trigger } = useMenuTrigger();
  const current = options.find((o) => o.value === value);
  return (
    <>
      <button
        type="button"
        className="inline-flex max-w-[240px] min-w-0 flex-none cursor-pointer items-center gap-1.5 rounded-[6px] bg-quaternary py-[3px] ps-2.5 pe-1.5 type-body text-primary transition-[background-color] duration-100 hover:brightness-125 aria-expanded:brightness-125"
        {...trigger}
      >
        <span className="min-w-0 truncate">{current?.label ?? ''}</span>
        <ChevronsUpDown size={13} strokeWidth={2.4} className="flex-none text-secondary" />
      </button>
      {origin && (
        <Menu {...origin} onClose={close} label={label} matchWidth>
          {options.map((o) => (
            <MenuItem
              key={String(o.value)}
              checked={o.value === value}
              onSelect={() => {
                close();
                if (o.value !== value) onChange(o.value);
                origin.anchor.focus({ preventScroll: true });
              }}
            >
              {o.label}
            </MenuItem>
          ))}
        </Menu>
      )}
    </>
  );
}
