import { ensureWebpDataUrl } from './imageQuality.ts';

export type OfflineQueueItemStatus =
  | 'saved_locally'
  | 'waiting_for_internet'
  | 'uploading'
  | 'analysing'
  | 'completed'
  | 'failed';

export interface OfflineObservationPayload {
  plotId?: number | null;
  crop: string;
  plantPart: string;
  growthStage: string;
  lightingCondition: string;
  imageBase64: string;
  farmerNotes?: string;
  temperatureC?: number | null;
  humidityPct?: number | null;
  rainfallMm?: number | null;
  autoMatched?: boolean;
  plantTag?: string;
  language?: string;
}

export interface OfflineQueueItem {
  localId: string;
  createdAt: string;
  updatedAt: string;
  status: OfflineQueueItemStatus;
  attempts: number;
  lastError?: string | null;
  serverObservationId?: number | null;
  payload: OfflineObservationPayload;
}

const DB_NAME = 'bloomguard_offline_v1';
const STORE_NAME = 'observation_queue';
const FALLBACK_KEY = 'bloomguard_offline_queue_fallback_v1';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'localId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function readFallback(): OfflineQueueItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallback(items: OfflineQueueItem[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  if (!isIndexedDbAvailable()) {
    return readFallback().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  try {
    const db = await openQueueDb();
    return await new Promise<OfflineQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as OfflineQueueItem[]) : [];
        resolve(items.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      };
      req.onerror = () => reject(req.error || new Error('Failed to list offline queue'));
    });
  } catch {
    return readFallback().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
}

async function putOfflineQueueItem(item: OfflineQueueItem): Promise<void> {
  if (!isIndexedDbAvailable()) {
    const items = readFallback().filter((i) => i.localId !== item.localId);
    items.unshift(item);
    writeFallback(items);
    return;
  }
  try {
    const db = await openQueueDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save offline item'));
    });
  } catch {
    const items = readFallback().filter((i) => i.localId !== item.localId);
    items.unshift(item);
    writeFallback(items);
  }
}

export async function removeOfflineQueueItem(localId: string): Promise<void> {
  if (!isIndexedDbAvailable()) {
    writeFallback(readFallback().filter((i) => i.localId !== localId));
    return;
  }
  try {
    const db = await openQueueDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(localId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to delete offline item'));
    });
  } catch {
    writeFallback(readFallback().filter((i) => i.localId !== localId));
  }
}

export async function enqueueOfflineObservation(
  payload: OfflineObservationPayload,
  initialStatus: OfflineQueueItemStatus = 'waiting_for_internet'
): Promise<OfflineQueueItem> {
  let normalizedImage = payload.imageBase64;
  if (
    typeof document !== 'undefined' &&
    normalizedImage &&
    normalizedImage.startsWith('data:image/') &&
    !normalizedImage.startsWith('data:image/webp;')
  ) {
    try {
      const compressed = await ensureWebpDataUrl(normalizedImage);
      normalizedImage = compressed.dataUrl;
    } catch {
      // Keep original image payload if client canvas re-encoding fails
    }
  }

  const now = new Date().toISOString();
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 10)
      : Math.random().toString(36).slice(2, 10);
  const item: OfflineQueueItem = {
    localId: `offline_${Date.now()}_${rand}`,
    createdAt: now,
    updatedAt: now,
    status: initialStatus,
    attempts: 0,
    lastError: null,
    serverObservationId: null,
    payload: {
      ...payload,
      imageBase64: normalizedImage,
    },
  };
  await putOfflineQueueItem(item);
  return item;
}

export async function updateOfflineQueueStatus(
  localId: string,
  status: OfflineQueueItemStatus,
  extra?: { lastError?: string | null; serverObservationId?: number | null; incrementAttempt?: boolean }
): Promise<OfflineQueueItem | null> {
  const all = await listOfflineQueue();
  const existing = all.find((i) => i.localId === localId);
  if (!existing) return null;
  const updated: OfflineQueueItem = {
    ...existing,
    status,
    updatedAt: new Date().toISOString(),
    attempts: extra?.incrementAttempt ? existing.attempts + 1 : existing.attempts,
    lastError: extra?.lastError !== undefined ? extra.lastError : existing.lastError,
    serverObservationId:
      extra?.serverObservationId !== undefined ? extra.serverObservationId : existing.serverObservationId,
  };
  await putOfflineQueueItem(updated);
  return updated;
}

export async function getPendingOfflineCount(): Promise<number> {
  const items = await listOfflineQueue();
  return items.filter((item) => item.status !== 'completed').length;
}

export async function clearCompletedOfflineItems(): Promise<void> {
  const items = await listOfflineQueue();
  for (const item of items) {
    if (item.status === 'completed') {
      await removeOfflineQueueItem(item.localId);
    }
  }
}

export async function clearAllOfflineQueue(): Promise<void> {
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(FALLBACK_KEY);
    } catch {
      // Ignore storage errors
    }
  }
  if (!isIndexedDbAvailable()) return;
  try {
    const db = await openQueueDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to clear offline queue'));
    });
  } catch {
    // Fallback already cleared above
  }
}

export async function syncOfflineQueue(
  uploadFn: (payload: OfflineObservationPayload) => Promise<{ observation?: { id?: number } } | any>,
  onProgress?: (items: OfflineQueueItem[]) => void
): Promise<{ synced: number; failed: number; items: OfflineQueueItem[] }> {
  const items = await listOfflineQueue();
  const candidates = items
    .filter((i) => i.status === 'saved_locally' || i.status === 'waiting_for_internet' || i.status === 'failed')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  let synced = 0;
  let failed = 0;

  for (const item of candidates) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await updateOfflineQueueStatus(item.localId, 'waiting_for_internet', {
        lastError: 'Waiting for internet connection',
      });
      continue;
    }

    await updateOfflineQueueStatus(item.localId, 'uploading', {
      lastError: null,
      incrementAttempt: true,
    });
    if (onProgress) onProgress(await listOfflineQueue());

    try {
      await updateOfflineQueueStatus(item.localId, 'analysing');
      if (onProgress) onProgress(await listOfflineQueue());
      let uploadPayload = item.payload;
      if (
        typeof document !== 'undefined' &&
        uploadPayload.imageBase64 &&
        uploadPayload.imageBase64.startsWith('data:image/') &&
        !uploadPayload.imageBase64.startsWith('data:image/webp;')
      ) {
        try {
          const compressed = await ensureWebpDataUrl(uploadPayload.imageBase64);
          uploadPayload = {
            ...uploadPayload,
            imageBase64: compressed.dataUrl,
          };
        } catch {
          // Proceed with stored payload if conversion fails
        }
      }
      const res = await uploadFn(uploadPayload);
      await updateOfflineQueueStatus(item.localId, 'completed', {
        lastError: null,
        serverObservationId: res?.observation?.id ?? res?.id ?? null,
      });
      synced += 1;
    } catch (err: any) {
      const isOfflineNow =
        (typeof navigator !== 'undefined' && !navigator.onLine) || Boolean(err?.isNetworkError);
      await updateOfflineQueueStatus(
        item.localId,
        isOfflineNow ? 'waiting_for_internet' : 'failed',
        {
          lastError: err?.message || 'Sync failed',
        }
      );
      failed += 1;
    }
    if (onProgress) onProgress(await listOfflineQueue());
  }

  return { synced, failed, items: await listOfflineQueue() };
}
