export interface QualityAssessmentResult {
  ok: boolean;
  score: number;
  issues: string[];
  width: number;
  height: number;
  meanBrightness: number;
  blurVariance: number;
  guidanceEn: string;
  guidanceKn: string;
}

export interface CompressedImageResult {
  dataUrl: string;
  byteSize: number;
  originalByteSize?: number;
  mimeType: 'image/webp' | 'image/jpeg';
  quality: QualityAssessmentResult;
}

export function estimateDataUrlByteSize(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const b64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const cleanLen = b64.replace(/\s+/g, '').length;
  if (cleanLen === 0) return 0;
  let padding = 0;
  if (b64.endsWith('==')) padding = 2;
  else if (b64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((cleanLen * 3) / 4) - padding);
}

let cachedWebpSupport: boolean | null = null;

export function supportsCanvasWebpEncoding(): boolean {
  if (cachedWebpSupport !== null) return cachedWebpSupport;
  if (typeof document === 'undefined') {
    cachedWebpSupport = false;
    return false;
  }
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const out = probe.toDataURL('image/webp', 0.8);
    cachedWebpSupport = out.startsWith('data:image/webp;');
  } catch {
    cachedWebpSupport = false;
  }
  return cachedWebpSupport;
}

export function encodeCanvasAsWebp(
  canvas: HTMLCanvasElement,
  options: {
    initialQuality?: number;
    minQuality?: number;
    maxBytes: number;
  }
): {
  dataUrl: string;
  byteSize: number;
  mimeType: 'image/webp' | 'image/jpeg';
  qualityUsed: number;
} {
  const initialQuality = options.initialQuality ?? 0.8;
  const minQuality = options.minQuality ?? 0.34;
  const useWebp = supportsCanvasWebpEncoding();
  const targetMime: 'image/webp' | 'image/jpeg' = useWebp ? 'image/webp' : 'image/jpeg';

  let qualityParam = initialQuality;
  let dataUrl = canvas.toDataURL(targetMime, qualityParam);
  // Double check output header in case a browser ignores image/webp on larger canvases
  const actualMime: 'image/webp' | 'image/jpeg' = dataUrl.startsWith('data:image/webp;')
    ? 'image/webp'
    : 'image/jpeg';

  if (actualMime !== targetMime) {
    dataUrl = canvas.toDataURL('image/jpeg', qualityParam);
  }

  let byteSize = estimateDataUrlByteSize(dataUrl);
  while (byteSize > options.maxBytes && qualityParam > minQuality) {
    qualityParam = Math.max(minQuality, Number((qualityParam - 0.08).toFixed(2)));
    dataUrl = canvas.toDataURL(actualMime, qualityParam);
    byteSize = estimateDataUrlByteSize(dataUrl);
    if (qualityParam <= minQuality) break;
  }

  return {
    dataUrl,
    byteSize,
    mimeType: actualMime,
    qualityUsed: qualityParam,
  };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);
const ALLOWED_IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;

function getCompressionTargets(lowDataMode: boolean) {
  return {
    maxDim: lowDataMode ? 800 : 1280,
    initialQuality: lowDataMode ? 0.6 : 0.8,
    minQuality: lowDataMode ? 0.3 : 0.34,
    maxBytes: lowDataMode ? 140_000 : 420_000,
  };
}

export async function compressAndAssessImage(
  file: File,
  lowDataMode: boolean
): Promise<CompressedImageResult> {
  const mime = String(file.type || '').toLowerCase();
  const fileName = String(file.name || '').trim();
  const mimeAllowed = mime ? ALLOWED_IMAGE_MIME_TYPES.has(mime) : ALLOWED_IMAGE_EXT_RE.test(fileName);
  if (!mimeAllowed) {
    throw new Error('Unsupported file format. Please choose a JPG, PNG, or WebP plant photo.');
  }
  if (file.size <= 0) {
    throw new Error('The selected file appears empty or corrupt. Please choose a clear plant photo.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Photo file exceeds 5 MB limit. Please upload a JPG, PNG, or WebP image under 5 MB.');
  }

  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(file);
    try {
      const result = await compressAndAssessDataUrl(objectUrl, lowDataMode);
      return {
        ...result,
        originalByteSize: file.size,
      };
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  const result = await compressAndAssessDataUrl(rawUrl, lowDataMode);
  return {
    ...result,
    originalByteSize: file.size,
  };
}

export async function compressAndAssessDataUrl(
  rawUrl: string,
  lowDataMode: boolean
): Promise<CompressedImageResult> {
  const img = await loadImageElement(rawUrl);
  const origWidth = img.naturalWidth || img.width;
  const origHeight = img.naturalHeight || img.height;

  const { maxDim } = getCompressionTargets(lowDataMode);
  let targetW = origWidth;
  let targetH = origHeight;
  if (origWidth > maxDim || origHeight > maxDim) {
    const scale = maxDim / Math.max(origWidth, origHeight);
    targetW = Math.max(1, Math.round(origWidth * scale));
    targetH = Math.max(1, Math.round(origHeight * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return compressAndAssessCanvas(canvas, lowDataMode, { origWidth, origHeight });
}

export async function compressAndAssessCanvas(
  sourceCanvas: HTMLCanvasElement,
  lowDataMode: boolean,
  origDims?: { origWidth: number; origHeight: number }
): Promise<CompressedImageResult> {
  const origWidth = origDims?.origWidth || sourceCanvas.width;
  const origHeight = origDims?.origHeight || sourceCanvas.height;
  const { maxDim, initialQuality, minQuality, maxBytes } = getCompressionTargets(lowDataMode);

  let workingCanvas = sourceCanvas;
  if (sourceCanvas.width > maxDim || sourceCanvas.height > maxDim) {
    const scale = maxDim / Math.max(sourceCanvas.width, sourceCanvas.height);
    const targetW = Math.max(1, Math.round(sourceCanvas.width * scale));
    const targetH = Math.max(1, Math.round(sourceCanvas.height * scale));
    const resized = document.createElement('canvas');
    resized.width = targetW;
    resized.height = targetH;
    const rCtx = resized.getContext('2d');
    if (!rCtx) {
      throw new Error('Canvas 2D context unavailable.');
    }
    rCtx.drawImage(sourceCanvas, 0, 0, targetW, targetH);
    workingCanvas = resized;
  }

  const encoded = encodeCanvasAsWebp(workingCanvas, {
    initialQuality,
    minQuality,
    maxBytes,
  });

  const sampleW = 160;
  const sampleH = 160;
  const sCanvas = document.createElement('canvas');
  sCanvas.width = sampleW;
  sCanvas.height = sampleH;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.drawImage(workingCanvas, 0, 0, sampleW, sampleH);
  const pixels = sCtx.getImageData(0, 0, sampleW, sampleH).data;

  const gray = new Float32Array(sampleW * sampleH);
  let brightnessSum = 0;
  for (let i = 0; i < sampleW * sampleH; i++) {
    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = luma;
    brightnessSum += luma;
  }
  const meanBrightness = brightnessSum / (sampleW * sampleH);

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const lap =
        gray[idx - sampleW] +
        gray[idx + sampleW] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }
  const meanLap = lapSum / count;
  const blurVariance = lapSqSum / count - meanLap * meanLap;

  const issues: string[] = [];
  if (origWidth < 260 || origHeight < 260) issues.push('low_resolution');
  if (meanBrightness < 34) issues.push('underexposed_dark');
  if (meanBrightness > 234) issues.push('overexposed_glare');
  if (blurVariance < 28) issues.push('blurry_focus');
  if (blurVariance >= 28 && blurVariance < 48 && Math.min(origWidth, origHeight) < 340) {
    issues.push('too_far_away');
  }

  let score = 1.0;
  if (issues.includes('low_resolution')) score -= 0.35;
  if (issues.includes('underexposed_dark') || issues.includes('overexposed_glare')) score -= 0.35;
  if (issues.includes('blurry_focus')) score -= 0.45;
  if (issues.includes('too_far_away')) score -= 0.25;
  score = Math.max(0, Math.min(1, Number(score.toFixed(2))));

  const ok = issues.length === 0 || score >= 0.45;

  let guidanceEn = 'Image quality looks clear for flower & crop inspection.';
  let guidanceKn = 'ಹೂವು ಮತ್ತು ಬೆಳೆ ತಪಾಸಣೆಗೆ ಫೋಟೋ ಸ್ಪಷ್ಟವಾಗಿದೆ.';
  if (!ok) {
    guidanceEn =
      'Photo unclear for reliable reading — hold 15–20 cm away in bright diffused daylight so petals and stigma/base are clear, then tap to focus.';
    guidanceKn =
      'ಫೋಟೋ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ — ದಯವಿಟ್ಟು 15–20 ಸೆಂ.ಮೀ. ದೂರದಿಂದ ಹಗಲಿನ ಬೆಳಕಿನಲ್ಲಿ ದಳಗಳು ಮತ್ತು ಹೂವಿನ ಬುಡ ಸ್ಪಷ್ಟವಾಗಿ ಕಾಣುವಂತೆ ಫೋಕಸ್ ಮಾಡಿ ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ.';
  } else if (issues.includes('too_far_away')) {
    guidanceEn =
      'Subject looks a bit distant — hold 15–20 cm away in daylight so petals and stigma/base fill the frame clearly.';
    guidanceKn =
      'ಹೂವು ದೂರದಿಂದ ಕಾಣುತ್ತಿದೆ — 15–20 ಸೆಂ.ಮೀ. ಹತ್ತಿರದಿಂದ ಹಗಲಿನ ಬೆಳಕಿನಲ್ಲಿ ಫೋಟೋ ತೆಗೆಯಿರಿ.';
  }

  return {
    dataUrl: encoded.dataUrl,
    byteSize: encoded.byteSize,
    mimeType: encoded.mimeType,
    quality: {
      ok,
      score,
      issues,
      width: origWidth,
      height: origHeight,
      meanBrightness: Number(meanBrightness.toFixed(1)),
      blurVariance: Number(blurVariance.toFixed(1)),
      guidanceEn,
      guidanceKn,
    },
  };
}

/**
 * Ensures any client-side image dataUrl is compressed as WebP (with JPEG fallback
 * only if the browser lacks canvas WebP encoding) before offline queueing or API upload.
 */
export async function ensureWebpDataUrl(
  dataUrl: string,
  lowDataMode = false
): Promise<{ dataUrl: string; byteSize: number; mimeType: 'image/webp' | 'image/jpeg' }> {
  const { maxBytes } = getCompressionTargets(lowDataMode);
  const currentBytes = estimateDataUrlByteSize(dataUrl);
  if (dataUrl.startsWith('data:image/webp;') && currentBytes > 0 && currentBytes <= maxBytes) {
    return {
      dataUrl,
      byteSize: currentBytes,
      mimeType: 'image/webp',
    };
  }
  if (typeof document === 'undefined') {
    return {
      dataUrl,
      byteSize: currentBytes,
      mimeType: dataUrl.startsWith('data:image/webp;') ? 'image/webp' : 'image/jpeg',
    };
  }
  const processed = await compressAndAssessDataUrl(dataUrl, lowDataMode);
  return {
    dataUrl: processed.dataUrl,
    byteSize: processed.byteSize,
    mimeType: processed.mimeType,
  };
}
