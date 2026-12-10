type Rgb = readonly [number, number, number];

export const DEFAULT_ACCENT = '#2c1b37';

export function normalizeAccent(value: string | null): string | null {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

function rgb(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function linearize(channel: number): number {
  const unit = channel / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
}

function luminance([red, green, blue]: Rgb): number {
  return 0.2126 * linearize(red) + 0.7152 * linearize(green) + 0.0722 * linearize(blue);
}

function contrast(a: Rgb, b: Rgb): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

function mix([red, green, blue]: Rgb, toward: number, amount: number): Rgb {
  const channel = (unit: number) => Math.round(unit + (toward - unit) * amount);
  return [channel(red), channel(green), channel(blue)];
}

function cssColor(color: Rgb, opacity = 1): string {
  return opacity === 1 ? `rgb(${color.join(', ')})` : `rgba(${color.join(', ')}, ${opacity})`;
}

export function accentTokens(hex: string, dark: boolean) {
  // Tint surfaces from the original swatch so the atmosphere keeps its hue
  // even when the interactive accent needs a contrast adjustment.
  const swatch = rgb(hex);
  const tint = (neutral: number, strength: number) => mix(swatch, neutral, 1 - strength);
  const page = dark ? tint(20, 0.13) : tint(250, 0.09);
  const glow = dark ? tint(22, 0.21) : tint(254, 0.14);
  const field = dark ? tint(34, 0.16) : tint(255, 0.05);
  const control = dark ? tint(42, 0.17) : tint(248, 0.09);
  const active = dark ? tint(43, 0.22) : tint(250, 0.16);
  const glass = dark ? tint(42, 0.19) : tint(255, 0.08);
  const group = dark ? tint(88, 0.25) : tint(255, 0.03);
  const surfaces = [page, glow, field, control, active, glass];
  const edge = dark ? 255 : 0;
  const ink = dark ? '#000000' : '#ffffff';
  // Leave room for visible hover and pressed states even for black or white.
  let color = mix(swatch, 255 - edge, 0.06);
  while (surfaces.some((surface) => contrast(color, surface) < 4.5) || contrast(color, rgb(ink)) < 4.5) {
    color = mix(color, edge, 0.08);
  }

  const base = cssColor(color);
  return {
    '--pageBG': cssColor(page),
    '--pageBG-rgb': page.join(', '),
    '--accent-glow': cssColor(glow),
    '--accent-glass': cssColor(glass, dark ? 0.56 : 0.64),
    '--accent-group': cssColor(group, dark ? 0.245 : 0.42),
    '--accent-artwork-surface': cssColor(tint(28, 0.14)),
    '--systemStandardThinMaterialSover': cssColor(glass, dark ? 0.54 : 0.62),
    '--systemStandardThickMaterialSover': cssColor(field, dark ? 0.96 : 0.93),
    '--systemHeaderMaterialSover': cssColor(field, 0.8),
    '--opaqueShelfBG': cssColor(field),
    '--footerBg': cssColor(field),
    '--field-fill': cssColor(field),
    '--control-fill': cssColor(control),
    '--control-active': cssColor(active),
    '--navSidebarSelectedState': cssColor(active),
    '--segmentedControlSelectedBG': cssColor(glass),
    '--keyColor': base,
    '--keyColor-rgb': color.join(', '),
    '--keyColor-rollover': cssColor(mix(color, edge, 0.25)),
    '--keyColor-pressed': cssColor(mix(color, edge, 0.45)),
    '--keyColorBG': base,
    '--selectionColor': base,
    '--on-accent': ink,
  };
}
