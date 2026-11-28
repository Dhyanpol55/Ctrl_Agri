export type SyncItemStatus =
  | 'saved_locally'
  | 'waiting_for_internet'
  | 'uploading'
  | 'analysing'
  | 'completed'
  | 'failed';

export interface OfflineObservationItem {
  clientUuid: string;
  plotId?: number | null;
  plantId?: number | null;
  plantCode?: string;
  clusterCode?: string;
  crop: string;
  growthStage: string;
  language?: string;
  imageDataUrl: string;
  extraImageUrls?: Array<{ role: string; dataUrl: string; capturedAt: string }>;
  notes: string;
  consentForCommunity: boolean;
  lightingCondition: string;
  cameraType: string;
  latitude?: number | null;
  longitude?: number | null;
  clientQualityScore: number;
  clientQualityIssues: string[];
  clientQualityRejected: boolean;
  useHighAccuracyModel: boolean;
  syncStatus: SyncItemStatus;
  errorMessage?: string;
  capturedAt: string;
}

export interface OfflineScoutingItem {
  clientUuid: string;
  plotId?: number | null;
  crop: string;
  protocolName: string;
  plantsInspected: number;
  clustersInspected: number;
  healthyCount: number;
  suspiciousCount: number;
  affectedProportion: number;
  symptomsSummary: string[];
  plantRecords: Array<{
    plantCode: string;
    clustersChecked: number;
    suspiciousClusters: number;
    symptoms: string[];
    notes: string;
  }>;
  nextInspectionDate: string;
  syncStatus: SyncItemStatus;
  capturedAt: string;
}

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

const DB_NAME = 'bloomguard_offline_v1';
const DB_VERSION = 1;
const STORE_OBS = 'observations_queue';
const STORE_SCOUT = 'scouting_queue';

function notifyQueueUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('bloomguard-queue-updated'));
  }
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_OBS)) {
        db.createObjectStore(STORE_OBS, { keyPath: 'clientUuid' });
      }
      if (!db.objectStoreNames.contains(STORE_SCOUT)) {
        db.createObjectStore(STORE_SCOUT, { keyPath: 'clientUuid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineObservation(item: OfflineObservationItem): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readwrite');
    tx.objectStore(STORE_OBS).put(item);
    tx.oncomplete = () => {
      notifyQueueUpdated();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineObservations(): Promise<OfflineObservationItem[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readonly');
    const req = tx.objectStore(STORE_OBS).getAll();
    req.onsuccess = () =>
      resolve(((req.result || []) as OfflineObservationItem[]).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)));
    req.onerror = () => reject(req.error);
  });
}

export async function updateOfflineObservationStatus(
  clientUuid: string,
  syncStatus: SyncItemStatus,
  errorMessage?: string
): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readwrite');
    const store = tx.objectStore(STORE_OBS);
    const getReq = store.get(clientUuid);
    getReq.onsuccess = () => {
      const row = getReq.result as OfflineObservationItem | undefined;
      if (row) {
        row.syncStatus = syncStatus;
        row.errorMessage = errorMessage;
        store.put(row);
      }
    };
    tx.oncomplete = () => {
      notifyQueueUpdated();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflineObservation(clientUuid: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_OBS, 'readwrite');
    tx.objectStore(STORE_OBS).delete(clientUuid);
    tx.oncomplete = () => {
      notifyQueueUpdated();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function enqueueOfflineScouting(item: OfflineScoutingItem): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SCOUT, 'readwrite');
    tx.objectStore(STORE_SCOUT).put(item);
    tx.oncomplete = () => {
      notifyQueueUpdated();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineScouting(): Promise<OfflineScoutingItem[]> {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SCOUT, 'readonly');
    const req = tx.objectStore(STORE_SCOUT).getAll();
    req.onsuccess = () =>
      resolve(((req.result || []) as OfflineScoutingItem[]).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)));
    req.onerror = () => reject(req.error);
  });
}

export async function removeOfflineScouting(clientUuid: string): Promise<void> {
  const db = await openOfflineDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_SCOUT, 'readwrite');
    tx.objectStore(STORE_SCOUT).delete(clientUuid);
    tx.oncomplete = () => {
      notifyQueueUpdated();
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });
}

export async function pruneStaleHttpErrorQueueItems(): Promise<number> {
  try {
    const [obs, scouts] = await Promise.all([listOfflineObservations(), listOfflineScouting()]);
    let removed = 0;
    for (const item of obs) {
      const msg = String(item.errorMessage || '');
      if (/http\s*[45]\d\d|404|not found|failed/i.test(msg) || item.syncStatus === 'failed') {
        await removeOfflineObservation(item.clientUuid);
        removed += 1;
      }
    }
    for (const item of scouts) {
      if (item.syncStatus === 'failed') {
        await removeOfflineScouting(item.clientUuid);
        removed += 1;
      }
    }
    return removed;
  } catch {
    return 0;
  }
}

export async function clearAllOfflineQueue(): Promise<void> {
  try {
    const [obs, scouts] = await Promise.all([listOfflineObservations(), listOfflineScouting()]);
    for (const item of obs) {
      await removeOfflineObservation(item.clientUuid);
    }
    for (const item of scouts) {
      await removeOfflineScouting(item.clientUuid);
    }
  } catch {
    // ignore
  }
}

export async function getOfflineQueueCount(): Promise<number> {
  try {
    const [obs, scouts] = await Promise.all([listOfflineObservations(), listOfflineScouting()]);
    return obs.filter((o) => o.syncStatus !== 'completed').length + scouts.filter((s) => s.syncStatus !== 'completed').length;
  } catch {
    return 0;
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

export async function compressAndAssessImage(
  file: File,
  lowDataMode: boolean
): Promise<{ dataUrl: string; byteSize: number; quality: QualityAssessmentResult }> {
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

  // Compress for low-RAM Android & rural bandwidth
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

  // Quality pre-check on downsampled 160x160 grid for speed on 2GB RAM devices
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

  // Laplacian variance for blur estimation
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
