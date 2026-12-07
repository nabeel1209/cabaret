const partySizes = [2, 3, 4, 5, 6, 7, 8, 9, 10];

export const DEFAULT_PARTY_SIZE = 5;

export function PartySizeSelect({ value, minimum = 2, disabled, onChange }: {
  value: number;
  minimum?: number;
  disabled: boolean;
  onChange: (size: number) => void;
}) {
  return (
    <select
      className="text-field shrink-0 type-body disabled:opacity-45"
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(Number(event.currentTarget.value))}
    >
      {partySizes.map((size) => <option key={size} value={size} disabled={size < minimum}>{size}</option>)}
    </select>
  );
}
