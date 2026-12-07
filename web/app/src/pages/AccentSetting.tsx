import { Check } from 'lucide-react';
import { DEFAULT_ACCENT } from '@/state/accent';
import { useAppearance } from '@/state/appearance';
import { settingsUi } from './settingsStyles';

const presets = [
  { name: 'Default blue', value: null },
  { name: 'Teal', value: '#087f8c' },
  { name: 'Green', value: '#387448' },
  { name: 'Amber', value: '#9c5608' },
  { name: 'Rose', value: '#b43b66' },
];

export function AccentSetting() {
  const accent = useAppearance((state) => state.accent);
  const setAccent = useAppearance((state) => state.setAccent);
  const presetName = presets.find(({ value }) => value === accent)?.name;

  return (
    <>
      <div className={`${settingsUi.row} flex-wrap gap-x-3`} role="group" aria-label="Accent color">
        <span>Accent color</span>
        <div className="flex flex-wrap">
          {presets.map(({ name, value }) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-pressed={accent === value}
              title={name}
              onClick={() => setAccent(value)}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-quinary focus-visible:outline-offset-0"
            >
              <span className="grid size-6 place-items-center rounded-full" style={{ backgroundColor: value ?? DEFAULT_ACCENT }}>
                {accent === value && <Check size={15} strokeWidth={2.5} className="text-white" aria-hidden="true" />}
              </span>
            </button>
          ))}
        </div>
      </div>
      <label className={settingsUi.controlRow}>
        <span>Custom color</span>
        <span className={settingsUi.value}>
          <span aria-hidden="true">{presetName ?? accent?.toUpperCase()}</span>
          <input
            type="color"
            aria-label="Custom accent color"
            value={accent ?? DEFAULT_ACCENT}
            onInput={(event) => setAccent(event.currentTarget.value)}
            className="h-9 w-10 shrink-0 cursor-pointer rounded-md"
          />
        </span>
      </label>
    </>
  );
}
