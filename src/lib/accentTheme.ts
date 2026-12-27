import {getColor, getPalette, getSwatches, type Color} from 'colorthief';

export interface WallpaperAccentPalette {
  /** Base extracted hex color from the wallpaper */
  rawHex: string;
  /** Primary accent for light mode (rich contrast against white text) */
  lightPrimary: string;
  lightHover: string;
  lightFg: string;
  lightSurface: string;
  lightAccentText: string;
  lightRing: string;
  /** Primary accent for dark mode (luminous against dark translucent glass) */
  darkPrimary: string;
  darkHover: string;
  darkFg: string;
  darkSurface: string;
  darkAccentText: string;
  darkRing: string;
}

const DEFAULT_PALETTE: WallpaperAccentPalette = {
  rawHex: '#0a84ff',
  lightPrimary: '#007aff',
  lightHover: '#0066d6',
  lightFg: '#ffffff',
  lightSurface: 'rgba(0, 122, 255, 0.12)',
  lightAccentText: '#0066d6',
  lightRing: 'rgba(0, 122, 255, 0.42)',
  darkPrimary: '#0a84ff',
  darkHover: '#409cff',
  darkFg: '#ffffff',
  darkSurface: 'rgba(10, 132, 255, 0.22)',
  darkAccentText: '#7cc4ff',
  darkRing: 'rgba(10, 132, 255, 0.60)',
};

const paletteCache = new Map<string, WallpaperAccentPalette>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const sat = clamp(s, 0, 100) / 100;
  const light = clamp(l, 0, 100) / 100;

  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = light - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hue < 60) {
    r = c;
    g = x;
  } else if (hue < 120) {
    r = x;
    g = c;
  } else if (hue < 180) {
    g = c;
    b = x;
  } else if (hue < 240) {
    g = x;
    b = c;
  } else if (hue < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
}

function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function pickBestForeground(rgb: [number, number, number]): string {
  const lum = relativeLuminance(rgb[0], rgb[1], rgb[2]);
  return lum > 0.48 ? '#071321' : '#ffffff';
}

function buildPaletteFromColor(color: Color): WallpaperAccentPalette {
  const hsl = color.hsl();
  const hue = hsl.h;
  // Keep desaturated wallpapers tasteful instead of turning the UI gray
  const baseSat = hsl.s < 18 ? 62 : hsl.s;

  const lightSat = clamp(baseSat, 58, 88);
  const lightLum = clamp(42, 36, 46);
  const lightRgb = hslToRgb(hue, lightSat, lightLum);
  const lightHoverRgb = hslToRgb(hue, lightSat, clamp(lightLum - 7, 26, 40));
  const lightTextRgb = hslToRgb(hue, clamp(lightSat + 4, 62, 90), 35);

  const darkSat = clamp(baseSat, 62, 92);
  const darkLum = clamp(54, 48, 58);
  const darkRgb = hslToRgb(hue, darkSat, darkLum);
  const darkHoverRgb = hslToRgb(hue, darkSat, clamp(darkLum + 9, 58, 72));
  const darkTextRgb = hslToRgb(hue, clamp(darkSat, 66, 95), 76);

  return {
    rawHex: color.hex(),
    lightPrimary: rgbToHex(...lightRgb),
    lightHover: rgbToHex(...lightHoverRgb),
    lightFg: pickBestForeground(lightRgb),
    lightSurface: `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.14)`,
    lightAccentText: rgbToHex(...lightTextRgb),
    lightRing: `rgba(${lightRgb[0]}, ${lightRgb[1]}, ${lightRgb[2]}, 0.42)`,
    darkPrimary: rgbToHex(...darkRgb),
    darkHover: rgbToHex(...darkHoverRgb),
    darkFg: pickBestForeground(darkRgb),
    darkSurface: `rgba(${darkRgb[0]}, ${darkRgb[1]}, ${darkRgb[2]}, 0.24)`,
    darkAccentText: rgbToHex(...darkTextRgb),
    darkRing: `rgba(${darkRgb[0]}, ${darkRgb[1]}, ${darkRgb[2]}, 0.58)`,
  };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Unable to load backdrop image: ${src}`));
    img.src = src;
  });
}

function selectAccentCandidate(
  swatches: Awaited<ReturnType<typeof getSwatches>>,
  palette: Color[] | null,
  dominant: Color | null,
): Color | null {
  const candidates: (Color | undefined | null)[] = [
    swatches.Vibrant?.color,
    swatches.LightVibrant?.color,
    swatches.DarkVibrant?.color,
    swatches.Muted?.color,
  ];

  // Prefer the first genuinely chromatic swatch
  for (const c of candidates) {
    if (c && c.hsl().s >= 22 && c.hsl().l >= 14 && c.hsl().l <= 88) {
      return c;
    }
  }

  // Otherwise choose the most vibrant readable color from the extracted palette
  if (palette && palette.length > 0) {
    const scored = [...palette].sort((a, b) => {
      const ha = a.hsl();
      const hb = b.hsl();
      const scoreA = ha.s * (1 - Math.abs(ha.l - 52) / 60);
      const scoreB = hb.s * (1 - Math.abs(hb.l - 52) / 60);
      return scoreB - scoreA;
    });
    if (scored[0]) return scored[0];
  }

  return dominant;
}

export async function extractWallpaperAccent(imageUrl: string | null): Promise<WallpaperAccentPalette> {
  if (!imageUrl) {
    return DEFAULT_PALETTE;
  }

  const cached = paletteCache.get(imageUrl);
  if (cached) {
    return cached;
  }

  try {
    const img = await loadImage(imageUrl);
    const [swatches, palette, dominant] = await Promise.all([
      getSwatches(img, {colorCount: 8, quality: 6, colorSpace: 'oklch'}),
      getPalette(img, {colorCount: 6, quality: 6, colorSpace: 'oklch'}),
      getColor(img, {quality: 8, colorSpace: 'oklch'}),
    ]);

    const best = selectAccentCandidate(swatches, palette, dominant);
    if (!best) {
      return DEFAULT_PALETTE;
    }

    const built = buildPaletteFromColor(best);
    paletteCache.set(imageUrl, built);
    return built;
  } catch {
    return DEFAULT_PALETTE;
  }
}

export function applyWallpaperAccent(palette: WallpaperAccentPalette, dark: boolean): void {
  const root = document.documentElement;
  if (dark) {
    root.style.setProperty('--primary', palette.darkPrimary);
    root.style.setProperty('--primary-foreground', palette.darkFg);
    root.style.setProperty('--accent', palette.darkPrimary);
    root.style.setProperty('--accent-hover', palette.darkHover);
    root.style.setProperty('--accent-surface', palette.darkSurface);
    root.style.setProperty('--accent-foreground', palette.darkAccentText);
    root.style.setProperty('--ring', palette.darkRing);
  } else {
    root.style.setProperty('--primary', palette.lightPrimary);
    root.style.setProperty('--primary-foreground', palette.lightFg);
    root.style.setProperty('--accent', palette.lightPrimary);
    root.style.setProperty('--accent-hover', palette.lightHover);
    root.style.setProperty('--accent-surface', palette.lightSurface);
    root.style.setProperty('--accent-foreground', palette.lightAccentText);
    root.style.setProperty('--ring', palette.lightRing);
  }
}

export function getDefaultAccentPalette(): WallpaperAccentPalette {
  return DEFAULT_PALETTE;
}
