import sharp from 'sharp';
import type { ImagePixelMetrics, ImagePreprocessingResult } from '../../shared/detectionTypes.ts';

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d > 1e-6) {
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  const s = max === 0 ? 0 : d / max;
  return [h * 360, s, max];
}

/**
 * Strips EXIF/GPS metadata, auto-orients using EXIF Orientation tag,
 * prepares resized buffers for Vision APIs (<= 1024px JPEG) and local classifiers (224x224),
 * and extracts visual/texture signals to separate genuine botanical textures from synthetic walls/screens.
 */
export async function preprocessImageBuffer(imageBuffer: Buffer): Promise<ImagePreprocessingResult> {
  const startedAt = Date.now();

  const meta = await sharp(imageBuffer).metadata();
  const origWidth = meta.width || 0;
  const origHeight = meta.height || 0;

  // Auto-rotate and re-encode JPEG without EXIF metadata (privacy + consistent orientation)
  const visionPipeline = sharp(imageBuffer)
    .rotate()
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 86, mozjpeg: false });
  const { data: visionBuffer, info: visionInfo } = await visionPipeline.toBuffer({
    resolveWithObject: true,
  });

  const classifierBuffer = await sharp(visionBuffer)
    .resize(224, 224, { fit: 'cover', position: 'centre' })
    .jpeg({ quality: 90 })
    .toBuffer();

  // Compute rich botanical & texture telemetry on 96x96 normalized patch
  const grid = 96;
  const { data: raw } = await sharp(visionBuffer)
    .resize(grid, grid, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const total = grid * grid;
  const lumaArr = new Float32Array(total);
  let greenFoliage = 0;
  let diseasedFoliage = 0;
  let floralPetal = 0;
  let palePetal = 0;
  let blueSkyWater = 0;
  let grayNeutral = 0;
  let skinWood = 0;
  let centerBotanical = 0;
  let centerPx = 0;
  let satSum = 0;
  let brightSum = 0;

  const greenMask = new Uint8Array(total);
  const vividMask = new Uint8Array(total);
  const colorBins = new Set<number>();

  for (let y = 0; y < grid; y++) {
    const inCenterY = y >= 18 && y < 78;
    for (let x = 0; x < grid; x++) {
      const idx = y * grid + x;
      const off = idx * 3;
      const r = raw[off];
      const g = raw[off + 1];
      const b = raw[off + 2];

      const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      lumaArr[idx] = luma;
      brightSum += luma;

      const [h, s, v] = rgbToHsv(r, g, b);
      satSum += s;
      colorBins.add(((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5));

      const exg = (2 * g - r - b) / 255;
      const isGreen = (exg > 0.06 && g >= r && g >= b * 0.95) || (h >= 68 && h <= 165 && s >= 0.16 && v >= 0.14);
      const isDiseased = !isGreen && h >= 22 && h <= 68 && s >= 0.22 && v >= 0.18 && v <= 0.78 && b < g * 0.88;
      const isVividFloral = s >= 0.34 && v >= 0.30 && !isGreen && (h <= 62 || h >= 255);
      const isBlueCyan = h >= 180 && h <= 252 && s >= 0.18 && b > r + 14;
      const isPale =
        !isGreen &&
        !isVividFloral &&
        !isBlueCyan &&
        v >= 0.56 &&
        s <= 0.32 &&
        (r + g + b) / 3 >= 140 &&
        (h <= 55 || h >= 290 || s <= 0.16);
      const isGray = s < 0.13 && v < 0.78;
      const isSkinWood = h >= 10 && h <= 34 && s >= 0.12 && s <= 0.36 && v >= 0.45 && b > 80;

      if (isGreen) {
        greenFoliage += 1;
        greenMask[idx] = 1;
      }
      if (isDiseased) diseasedFoliage += 1;
      if (isVividFloral) {
        floralPetal += 1;
        vividMask[idx] = 1;
      }
      if (isPale) palePetal += 1;
      if (isBlueCyan) blueSkyWater += 1;
      if (isGray) grayNeutral += 1;
      if (isSkinWood) skinWood += 1;

      if (inCenterY && x >= 18 && x < 78) {
        centerPx += 1;
        if (isGreen || isDiseased || isVividFloral) centerBotanical += 1;
      }
    }
  }

  let edgeHits = 0;
  let flatGridEdges = 0;
  let diagonalOrganicEdges = 0;
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;

  for (let y = 1; y < grid - 1; y++) {
    for (let x = 1; x < grid - 1; x++) {
      const idx = y * grid + x;
      const dx = Math.abs(lumaArr[idx + 1] - lumaArr[idx - 1]);
      const dy = Math.abs(lumaArr[idx + grid] - lumaArr[idx - grid]);
      const gMag = dx + dy;
      if (gMag > 0.12) {
        edgeHits += 1;
        if (dx > 0.04 && dy > 0.04) diagonalOrganicEdges += 1;
      }
      if ((dx > 0.28 && dy < 0.04) || (dy > 0.28 && dx < 0.04)) flatGridEdges += 1;

      const lap = (lumaArr[idx - grid] + lumaArr[idx + grid] + lumaArr[idx - 1] + lumaArr[idx + 1] - 4 * lumaArr[idx]) * 255;
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount += 1;
    }
  }

  const meanLap = lapSum / Math.max(1, lapCount);
  const blurVariance = Math.max(0, lapSqSum / Math.max(1, lapCount) - meanLap * meanLap);
  const edgeDenom = (grid - 2) * (grid - 2);

  const metrics: ImagePixelMetrics = {
    greenFoliagePct: Number((greenFoliage / total).toFixed(3)),
    diseasedFoliagePct: Number((diseasedFoliage / total).toFixed(3)),
    floralPetalPct: Number((floralPetal / total).toFixed(3)),
    palePetalPct: Number((palePetal / total).toFixed(3)),
    centerBotanicalPct: Number((centerBotanical / Math.max(1, centerPx)).toFixed(3)),
    blueSkyWaterPct: Number((blueSkyWater / total).toFixed(3)),
    grayNeutralPct: Number((grayNeutral / total).toFixed(3)),
    skinWoodPct: Number((skinWood / total).toFixed(3)),
    edgeDensity: Number((edgeHits / edgeDenom).toFixed(3)),
    organicTextureRatio: Number((diagonalOrganicEdges / Math.max(1, edgeHits)).toFixed(3)),
    axisAlignedRatio: Number((flatGridEdges / Math.max(1, edgeHits)).toFixed(3)),
    meanSaturation: Number((satSum / total).toFixed(3)),
    meanBrightness: Number((brightSum / total).toFixed(3)),
    blurVariance: Number(blurVariance.toFixed(1)),
    colorClusterCount: colorBins.size,
  };

  return {
    visionBuffer,
    visionBase64: visionBuffer.toString('base64'),
    visionMimeType: 'image/jpeg',
    classifierBuffer,
    origWidth: origWidth || visionInfo.width,
    origHeight: origHeight || visionInfo.height,
    processedWidth: visionInfo.width,
    processedHeight: visionInfo.height,
    exifStripped: true,
    orientationNormalized: true,
    metrics,
    durationMs: Date.now() - startedAt,
  };
}
