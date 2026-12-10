import { encodeCanvasAsWebp, ensureWebpDataUrl, estimateDataUrlByteSize } from './imageQuality.ts';

export type ImageFilterPresetId =
  | 'original'
  | 'lesion_contrast'
  | 'chlorosis_boost'
  | 'grayscale_texture'
  | 'shadow_lift'
  | 'inverted_spots'
  | 'custom';

export interface ImageFilterSettings {
  preset: ImageFilterPresetId;
  brightness: number; // 50..200 (%)
  contrast: number; // 50..220 (%)
  saturate: number; // 0..240 (%)
  grayscale: number; // 0..100 (%)
  invert: number; // 0..100 (%)
}

export interface ImageFilterPresetDefinition {
  id: Exclude<ImageFilterPresetId, 'custom'>;
  label: string;
  symptomHint: string;
  settings: ImageFilterSettings;
}

export const DEFAULT_IMAGE_FILTER: ImageFilterSettings = {
  preset: 'original',
  brightness: 100,
  contrast: 100,
  saturate: 100,
  grayscale: 0,
  invert: 0,
};

export const IMAGE_FILTER_PRESETS: ImageFilterPresetDefinition[] = [
  {
    id: 'original',
    label: 'Original',
    symptomHint: 'Unmodified capture',
    settings: { ...DEFAULT_IMAGE_FILTER },
  },
  {
    id: 'lesion_contrast',
    label: 'Lesion Contrast',
    symptomHint: 'Highlights faint brown spots, necrotic borders & concentric blight rings',
    settings: {
      preset: 'lesion_contrast',
      brightness: 104,
      contrast: 148,
      saturate: 118,
      grayscale: 0,
      invert: 0,
    },
  },
  {
    id: 'chlorosis_boost',
    label: 'Chlorosis Boost',
    symptomHint: 'Amplifies yellowing halos, vein clearing & orange rust pustules',
    settings: {
      preset: 'chlorosis_boost',
      brightness: 106,
      contrast: 122,
      saturate: 172,
      grayscale: 0,
      invert: 0,
    },
  },
  {
    id: 'grayscale_texture',
    label: 'Grayscale Texture',
    symptomHint: 'Removes color distraction to inspect powdery mildew, mold & chewing marks',
    settings: {
      preset: 'grayscale_texture',
      brightness: 102,
      contrast: 138,
      saturate: 100,
      grayscale: 100,
      invert: 0,
    },
  },
  {
    id: 'shadow_lift',
    label: 'Shadow Lift',
    symptomHint: 'Brightens shaded leaf undersides, dense flower clusters & dark buds',
    settings: {
      preset: 'shadow_lift',
      brightness: 132,
      contrast: 116,
      saturate: 110,
      grayscale: 0,
      invert: 0,
    },
  },
  {
    id: 'inverted_spots',
    label: 'Inverted Halos',
    symptomHint: 'Negative view to reveal translucent bacterial water-soaking & mite stippling',
    settings: {
      preset: 'inverted_spots',
      brightness: 100,
      contrast: 124,
      saturate: 100,
      grayscale: 0,
      invert: 100,
    },
  },
];

export function clampFilterSettings(input: Partial<ImageFilterSettings>): ImageFilterSettings {
  const clamp = (val: number | undefined, min: number, max: number, fallback: number) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : fallback;
    return Math.max(min, Math.min(max, n));
  };
  return {
    preset: input.preset || 'custom',
    brightness: clamp(input.brightness, 50, 200, 100),
    contrast: clamp(input.contrast, 50, 220, 100),
    saturate: clamp(input.saturate, 0, 240, 100),
    grayscale: clamp(input.grayscale, 0, 100, 0),
    invert: clamp(input.invert, 0, 100, 0),
  };
}

export function isDefaultImageFilter(settings: ImageFilterSettings): boolean {
  return (
    settings.brightness === 100 &&
    settings.contrast === 100 &&
    settings.saturate === 100 &&
    settings.grayscale === 0 &&
    settings.invert === 0
  );
}

export function isColorNeutralFilter(settings: ImageFilterSettings): boolean {
  return settings.grayscale > 0 || settings.invert > 0;
}

export function findMatchingFilterPreset(settings: ImageFilterSettings): ImageFilterPresetId {
  for (const p of IMAGE_FILTER_PRESETS) {
    const s = p.settings;
    if (
      s.brightness === settings.brightness &&
      s.contrast === settings.contrast &&
      s.saturate === settings.saturate &&
      s.grayscale === settings.grayscale &&
      s.invert === settings.invert
    ) {
      return p.id;
    }
  }
  return 'custom';
}

export function buildCssFilterString(settings: ImageFilterSettings): string {
  if (isDefaultImageFilter(settings)) return 'none';
  const parts: string[] = [];
  if (settings.brightness !== 100) parts.push(`brightness(${settings.brightness}%)`);
  if (settings.contrast !== 100) parts.push(`contrast(${settings.contrast}%)`);
  if (settings.saturate !== 100) parts.push(`saturate(${settings.saturate}%)`);
  if (settings.grayscale !== 0) parts.push(`grayscale(${settings.grayscale}%)`);
  if (settings.invert !== 0) parts.push(`invert(${settings.invert}%)`);
  return parts.join(' ') || 'none';
}

export function formatFilterSummary(settings: ImageFilterSettings): string {
  if (isDefaultImageFilter(settings)) return 'Original';
  const parts: string[] = [];
  if (settings.contrast !== 100) parts.push(`Contrast ${settings.contrast}%`);
  if (settings.brightness !== 100) parts.push(`Brightness ${settings.brightness}%`);
  if (settings.saturate !== 100) parts.push(`Saturation ${settings.saturate}%`);
  if (settings.grayscale > 0) parts.push(`Grayscale ${settings.grayscale}%`);
  if (settings.invert > 0) parts.push(`Invert ${settings.invert}%`);
  return parts.join(' · ');
}

function applyPixelFiltersFallback(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: ImageFilterSettings
) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  const bScale = settings.brightness / 100;
  const cScale = settings.contrast / 100;
  const sScale = settings.saturate / 100;
  const gAmt = settings.grayscale / 100;
  const invAmt = settings.invert / 100;

  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * bScale;
    let g = d[i + 1] * bScale;
    let b = d[i + 2] * bScale;

    if (cScale !== 1) {
      r = (r - 128) * cScale + 128;
      g = (g - 128) * cScale + 128;
      b = (b - 128) * cScale + 128;
    }

    if (sScale !== 1) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = luma + (r - luma) * sScale;
      g = luma + (g - luma) * sScale;
      b = luma + (b - luma) * sScale;
    }

    if (gAmt > 0) {
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = r * (1 - gAmt) + luma * gAmt;
      g = g * (1 - gAmt) + luma * gAmt;
      b = b * (1 - gAmt) + luma * gAmt;
    }

    if (invAmt > 0) {
      r = r * (1 - invAmt) + (255 - r) * invAmt;
      g = g * (1 - invAmt) + (255 - g) * invAmt;
      b = b * (1 - invAmt) + (255 - b) * invAmt;
    }

    d[i] = Math.max(0, Math.min(255, Math.round(r)));
    d[i + 1] = Math.max(0, Math.min(255, Math.round(g)));
    d[i + 2] = Math.max(0, Math.min(255, Math.round(b)));
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Renders an image dataUrl with the selected filters baked into a compressed WebP dataUrl
 * (with JPEG fallback if unsupported) for submission to visual diagnosis models.
 */
export async function applyFiltersToDataUrl(
  rawUrl: string,
  settings: ImageFilterSettings,
  lowDataMode = false
): Promise<{ dataUrl: string; byteSize: number }> {
  if (isDefaultImageFilter(settings)) {
    const ensured = await ensureWebpDataUrl(rawUrl, lowDataMode);
    return {
      dataUrl: ensured.dataUrl,
      byteSize: ensured.byteSize,
    };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image for filter export.'));
    el.src = rawUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: rawUrl,
      byteSize: estimateDataUrlByteSize(rawUrl),
    };
  }

  const cssFilter = buildCssFilterString(settings);
  if ('filter' in ctx && typeof ctx.filter === 'string') {
    ctx.filter = cssFilter;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.filter = 'none';
  } else {
    ctx.drawImage(img, 0, 0, w, h);
    applyPixelFiltersFallback(ctx, w, h, settings);
  }

  const encoded = encodeCanvasAsWebp(canvas, {
    initialQuality: lowDataMode ? 0.62 : 0.82,
    minQuality: lowDataMode ? 0.3 : 0.34,
    maxBytes: lowDataMode ? 140_000 : 420_000,
  });

  return {
    dataUrl: encoded.dataUrl,
    byteSize: encoded.byteSize,
  };
}
