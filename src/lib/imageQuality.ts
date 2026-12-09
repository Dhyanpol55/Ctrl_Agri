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

export async function compressAndAssessImage(
  file: File,
  lowDataMode: boolean
): Promise<{ dataUrl: string; byteSize: number; quality: QualityAssessmentResult }> {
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

  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  return compressAndAssessDataUrl(rawUrl, lowDataMode);
}

export async function compressAndAssessDataUrl(
  rawUrl: string,
  lowDataMode: boolean
): Promise<{ dataUrl: string; byteSize: number; quality: QualityAssessmentResult }> {
  const img = await loadImageElement(rawUrl);
  const origWidth = img.naturalWidth || img.width;
  const origHeight = img.naturalHeight || img.height;

  const maxDim = lowDataMode ? 800 : 1280;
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

  let qualityParam = lowDataMode ? 0.62 : 0.82;
  let dataUrl = canvas.toDataURL('image/jpeg', qualityParam);
  const maxBytes = lowDataMode ? 185_000 : 580_000;
  while (dataUrl.length * 0.75 > maxBytes && qualityParam > 0.35) {
    qualityParam -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', qualityParam);
  }

  const sampleW = 160;
  const sampleH = 160;
  const sCanvas = document.createElement('canvas');
  sCanvas.width = sampleW;
  sCanvas.height = sampleH;
  const sCtx = sCanvas.getContext('2d')!;
  sCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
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

  let score = 1.0;
  if (issues.includes('low_resolution')) score -= 0.35;
  if (issues.includes('underexposed_dark') || issues.includes('overexposed_glare')) score -= 0.35;
  if (issues.includes('blurry_focus')) score -= 0.45;
  score = Math.max(0, Math.min(1, Number(score.toFixed(2))));

  const ok = issues.length === 0 || score >= 0.45;

  let guidanceEn = 'Image quality looks clear for flower inspection.';
  let guidanceKn = 'ಹೂವಿನ ತಪಾಸಣೆಗೆ ಫೋಟೋ ಸ್ಪಷ್ಟವಾಗಿದೆ.';
  if (!ok) {
    guidanceEn = `Retake recommended (${issues.join(', ').replace(/_/g, ' ')}). Hold steady 15–25 cm away in diffused daylight and tap the flower to focus.`;
    guidanceKn = 'ಫೋಟೋ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ (ಮಸುಕು ಅಥವಾ ಬೆಳಕಿನ ಕೊರತೆ). ದಯವಿಟ್ಟು 15–25 ಸೆಂ.ಮೀ. ದೂರದಿಂದ ಉತ್ತಮ ಬೆಳಕಿನಲ್ಲಿ ಮತ್ತೆ ಫೋಟೋ ತೆಗೆಯಿರಿ.';
  }

  return {
    dataUrl,
    byteSize: Math.round(dataUrl.length * 0.75),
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
