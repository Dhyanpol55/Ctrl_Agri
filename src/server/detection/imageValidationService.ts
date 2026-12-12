import sharp from 'sharp';
import type { ImageValidationResult } from '../../shared/detectionTypes.ts';

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_IMAGE_DECODED_BYTES = 5 * 1024 * 1024; // 5 MB

export function hasValidImageMagicBytes(buf: Buffer, mimeType: string): boolean {
  const normalized = mimeType.toLowerCase();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (normalized === 'image/png') {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (normalized === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface DecodedPayloadCheck {
  ok: true;
  base64Data: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  imageDataUrl: string;
  buffer: Buffer;
}

export interface DecodedPayloadFailure {
  ok: false;
  status: number;
  errorCode: string;
  error: string;
}

export function decodeAndVerifyImagePayload(body: {
  imageDataUrl?: unknown;
  imageBase64?: unknown;
  mimeType?: unknown;
}): DecodedPayloadCheck | DecodedPayloadFailure {
  const rawUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
  const rawB64 = typeof body?.imageBase64 === 'string' ? body.imageBase64.trim() : '';
  let mimeType =
    typeof body?.mimeType === 'string' && body.mimeType.trim()
      ? body.mimeType.trim().toLowerCase()
      : 'image/jpeg';
  let base64Data = rawB64;

  if (!rawUrl && !rawB64) {
    return {
      ok: false,
      status: 400,
      errorCode: 'MISSING_IMAGE',
      error: 'An image (JPG, PNG, or WebP) is required for detection.',
    };
  }

  if (rawUrl) {
    if (!rawUrl.startsWith('data:')) {
      return {
        ok: false,
        status: 400,
        errorCode: 'INVALID_DATA_URL',
        error: 'Invalid imageDataUrl format. Expected base64 data URL (JPEG, PNG, or WebP).',
      };
    }
    const match = rawUrl.match(/^data:([^;]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
      return {
        ok: false,
        status: 400,
        errorCode: 'MALFORMED_DATA_URL',
        error: 'Malformed or corrupted image data URL.',
      };
    }
    mimeType = match[1].toLowerCase();
    if (!base64Data) {
      base64Data = match[2].replace(/\s+/g, '');
    }
  }

  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'UNSUPPORTED_FORMAT',
      error: `Unsupported image format (${mimeType}). Only JPG/JPEG, PNG, and WebP images are supported.`,
    };
  }

  const cleanB64 = base64Data.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'INVALID_BASE64',
      error: 'Image base64 encoding is invalid or corrupted.',
    };
  }

  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      errorCode: 'EMPTY_IMAGE',
      error: 'Uploaded image file is empty.',
    };
  }

  if (buffer.length > MAX_IMAGE_DECODED_BYTES) {
    return {
      ok: false,
      status: 413,
      errorCode: 'FILE_TOO_LARGE',
      error: 'Image exceeds the 5 MB upload limit. Please compress or resize before uploading.',
    };
  }

  if (!hasValidImageMagicBytes(buffer, mimeType)) {
    return {
      ok: false,
      status: 400,
      errorCode: 'CORRUPT_SIGNATURE',
      error: 'Invalid or corrupted image file signature (does not match JPEG, PNG, or WebP headers).',
    };
  }

  const normalizedMime = (mimeType === 'image/jpg' ? 'image/jpeg' : mimeType) as
    | 'image/jpeg'
    | 'image/png'
    | 'image/webp';
  const canonicalDataUrl = rawUrl || `data:${normalizedMime};base64,${cleanB64}`;

  return {
    ok: true,
    base64Data: cleanB64,
    mimeType: normalizedMime,
    imageDataUrl: canonicalDataUrl,
    buffer,
  };
}

/**
 * Validates decoded pixel integrity, resolution, brightness, and sharpness (Laplacian variance).
 * Never treats blurry, black, blank-white, or corrupted images as diagnosable foliage.
 */
export async function validateDecodedImageBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  clientQualityScore?: number;
  clientQualityIssues?: string[];
  clientQualityRejected?: boolean;
}): Promise<ImageValidationResult> {
  const { buffer, mimeType } = params;
  const issues: string[] = Array.isArray(params.clientQualityIssues)
    ? params.clientQualityIssues.map((s) => String(s)).filter(Boolean)
    : [];

  if (!buffer || buffer.length < 24) {
    return {
      valid: false,
      mimeType,
      byteSize: buffer?.length || 0,
      width: 0,
      height: 0,
      aspectRatio: 1,
      meanBrightness: 0,
      blurVariance: 0,
      issues: ['empty_or_truncated'],
      errorCode: 'CORRUPT_IMAGE',
      reason: 'Uploaded image file is empty or truncated.',
      retakeGuidance: 'Please upload a complete JPG, PNG, or WebP photograph.',
    };
  }

  let width = 0;
  let height = 0;
  let sampleData: Buffer;
  const sampleSize = 128;

  try {
    const img = sharp(buffer, { failOn: 'error' }).rotate();
    const meta = await img.metadata();
    width = meta.width || 0;
    height = meta.height || 0;
    if (width < 16 || height < 16) {
      return {
        valid: false,
        mimeType,
        byteSize: buffer.length,
        width,
        height,
        aspectRatio: 1,
        meanBrightness: 0,
        blurVariance: 0,
        issues: ['dimensions_too_small'],
        errorCode: 'RESOLUTION_TOO_SMALL',
        reason: `Image resolution (${width}x${height}) is too small to inspect plant details.`,
        retakeGuidance: 'Capture a clearer photo at least 300x300 pixels.',
      };
    }

    sampleData = await sharp(buffer, { failOn: 'error' })
      .rotate()
      .resize(sampleSize, sampleSize, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer();
  } catch {
    return {
      valid: false,
      mimeType,
      byteSize: buffer.length,
      width,
      height,
      aspectRatio: 1,
      meanBrightness: 0,
      blurVariance: 0,
      issues: ['corrupt_pixel_stream'],
      errorCode: 'CORRUPT_IMAGE',
      reason: 'Image pixel data is unreadable or corrupted.',
      retakeGuidance: 'Re-export or take a fresh JPG/PNG photo and try again.',
    };
  }

  const total = sampleSize * sampleSize;
  const gray = new Float32Array(total);
  let brightnessSum = 0;
  for (let i = 0; i < total; i++) {
    const r = sampleData[i * 3];
    const g = sampleData[i * 3 + 1];
    const b = sampleData[i * 3 + 2];
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = luma;
    brightnessSum += luma;
  }
  const meanBrightness = brightnessSum / total;

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sampleSize - 1; y++) {
    for (let x = 1; x < sampleSize - 1; x++) {
      const idx = y * sampleSize + x;
      const lap = gray[idx - sampleSize] + gray[idx + sampleSize] + gray[idx - 1] + gray[idx + 1] - 4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count += 1;
    }
  }
  const meanLap = lapSum / Math.max(1, count);
  const blurVariance = Math.max(0, lapSqSum / Math.max(1, count) - meanLap * meanLap);

  const minSide = Math.min(width, height);
  if (minSide < 64 && !issues.includes('tiny_resolution')) {
    issues.push('tiny_resolution');
  } else if (minSide < 220 && !issues.includes('low_resolution')) {
    issues.push('low_resolution');
  }
  if (meanBrightness < 18 && !issues.includes('severely_underexposed')) {
    issues.push('severely_underexposed');
  }
  if (meanBrightness > 246 && !issues.includes('washed_out_blank')) {
    issues.push('washed_out_blank');
  }
  if (blurVariance < 12 && !issues.includes('blurry_or_featureless')) {
    issues.push('blurry_or_featureless');
  }

  const clientRejected =
    Boolean(params.clientQualityRejected) ||
    (typeof params.clientQualityScore === 'number' && params.clientQualityScore < 0.35);

  const severelyDarkOrBlank = meanBrightness < 14 || meanBrightness > 248;
  const severelyBlurry = blurVariance < 12;
  const tooSmallToAnalyze = minSide < 48;

  if (tooSmallToAnalyze) {
    return {
      valid: false,
      mimeType,
      byteSize: buffer.length,
      width,
      height,
      aspectRatio: Number((width / Math.max(1, height)).toFixed(2)),
      meanBrightness: Number(meanBrightness.toFixed(1)),
      blurVariance: Number(blurVariance.toFixed(1)),
      issues,
      errorCode: 'RESOLUTION_TOO_SMALL',
      reason: `Image (${width}x${height}) is below minimum 48x48 resolution for reliable botanical inspection.`,
      retakeGuidance: 'Upload or capture a sharper close-up photo (at least 300px wide).',
    };
  }

  if (clientRejected || severelyDarkOrBlank || severelyBlurry) {
    const errorCode =
      meanBrightness < 14
        ? 'IMAGE_TOO_DARK'
        : meanBrightness > 248
          ? 'IMAGE_OVEREXPOSED'
          : severelyBlurry
            ? 'IMAGE_BLURRY'
            : 'QUALITY_GATE_REJECTED';
    return {
      valid: false,
      mimeType,
      byteSize: buffer.length,
      width,
      height,
      aspectRatio: Number((width / Math.max(1, height)).toFixed(2)),
      meanBrightness: Number(meanBrightness.toFixed(1)),
      blurVariance: Number(blurVariance.toFixed(1)),
      issues: issues.length > 0 ? issues : ['low_clarity_or_exposure'],
      errorCode,
      reason:
        meanBrightness < 14
          ? 'Image is too dark / underexposed to assess reliably.'
          : meanBrightness > 248
            ? 'Image is washed-out / overexposed blank white to assess reliably.'
            : severelyBlurry
              ? 'Image is too blurry or uniform to distinguish leaf or flower details reliably.'
              : `Photo clarity too low (${issues.join(', ') || 'blurry or dark'}) — unable to assess reliably.`,
      retakeGuidance:
        'Hold 15–20 cm away in daylight so petals and stigma/base are clear, tap the plant subject to lock focus, and retake.',
    };
  }

  return {
    valid: true,
    mimeType,
    byteSize: buffer.length,
    width,
    height,
    aspectRatio: Number((width / Math.max(1, height)).toFixed(2)),
    meanBrightness: Number(meanBrightness.toFixed(1)),
    blurVariance: Number(blurVariance.toFixed(1)),
    issues,
  };
}
