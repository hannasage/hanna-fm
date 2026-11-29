/**
 * Colors for the contrast check on the genre families. Pure functions, no reads, no secrets.
 * Contrast is WCAG 2: the ratio of two relative luminances, each with 0.05 added, the lighter one over the darker one.
 */

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

/** `#rgb` or `#rrggbb`, in either case, as three whole numbers from 0 to 255. Throws on anything else. */
export function parseHexColor(color: string): [number, number, number] {
  if (typeof color !== "string" || !HEX.test(color)) throw new Error(`"${String(color)}" is not a hex color (#rgb or #rrggbb).`);
  const digits = color.length === 4 ? [...color.slice(1)].map((digit) => digit + digit).join("") : color.slice(1);
  return [0, 2, 4].map((at) => parseInt(digits.slice(at, at + 2), 16)) as [number, number, number];
}

/** The light a color gives off, from 0 (black) to 1 (white), as WCAG 2 defines it. */
export function relativeLuminance(color: string): number {
  const [red, green, blue] = parseHexColor(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The WCAG 2 contrast ratio of two colors, from 1 (the same) to 21 (black on white). It does not matter which comes first. */
export function contrastRatio(a: string, b: string): number {
  const first = relativeLuminance(a);
  const second = relativeLuminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** The hue of a color in degrees, 0 to 360. A grey has no hue and reads as 0. */
export function hexToHue(color: string): number {
  const [red, green, blue] = parseHexColor(color).map((channel) => channel / 255) as [number, number, number];
  const high = Math.max(red, green, blue);
  const low = Math.min(red, green, blue);
  const spread = high - low;
  if (spread === 0) return 0;
  const sector = high === red ? ((green - blue) / spread) % 6 : high === green ? (blue - red) / spread + 2 : (red - green) / spread + 4;
  return ((sector * 60) % 360 + 360) % 360;
}

/** The shorter way round the colour circle between two hues, in degrees, 0 to 180. */
export function hueDistance(a: number, b: number): number {
  const apart = Math.abs(a - b) % 360;
  return Math.min(apart, 360 - apart);
}

/** A color in CIELAB (D65 white point): lightness 0 to 100, and two axes of hue and chroma. */
function toLab(color: string): [number, number, number] {
  const [red, green, blue] = parseHexColor(color).map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const x = (0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047;
  const y = 0.2126729 * red + 0.7151522 * green + 0.072175 * blue;
  const z = (0.0193339 * red + 0.119192 * green + 0.9503041 * blue) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/**
 * How far apart two colors look: the straight distance between them in CIELAB (CIE76). 0 is the same color, and black to
 * white is 100. About 2 is the least a trained eye sees. Two colors under about 15 are easy to mistake for each other in a
 * small dot, which is why a family color keeps MIN_COLOR_DISTANCE from every other. The ingest repository holds the same function.
 */
export function colorDistance(a: string, b: string): number {
  const [l1, a1, b1] = toLab(a);
  const [l2, a2, b2] = toLab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}
