import { getFreshIdToken } from './firebase.ts';
import { getSupabaseAccessToken } from './supabase.ts';

const CLIENT_SESSION_KEY = 'bloomguard_customer_session_v1';

export function getCustomerSessionId(): string {
  if (typeof window === 'undefined') return 'server_session';
  let id = localStorage.getItem(CLIENT_SESSION_KEY);
  if (!id || !/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    id = `bg_${rand}`;
    localStorage.setItem(CLIENT_SESSION_KEY, id);
  }
  return id;
}

const ENV_API_BASE = String((import.meta as any).env?.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export const API_BASE_URL = ENV_API_BASE;

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  if (!API_BASE_URL) return normalizedPath;
  if (typeof window !== 'undefined' && window.location.origin === API_BASE_URL) {
    return normalizedPath;
  }
  return `${API_BASE_URL}${normalizedPath}`;
}

let backendWarmed = false;

export async function warmUpBackend(): Promise<void> {
  if (backendWarmed || typeof window === 'undefined') return;
  backendWarmed = true;
  try {
    await fetch(resolveApiUrl('/api/v1/health'), {
      method: 'GET',
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(45000) : undefined,
    });
  } catch {
    // Non-fatal wake-up ping for Render free-tier cold starts
  }
}

const ROUTE_ALIASES: Record<string, string[]> = {
  '/api/v1/detect': ['/api/detect', '/api/v1/scan/detect', '/api/scan/detect'],
  '/api/v1/crops/identify': ['/api/v1/crop-identify', '/api/crop-identify', '/api/identify'],
  '/api/v1/observations': ['/api/observations', '/api/v1/scan', '/api/scan'],
  '/api/v1/models/plantdoc': ['/api/models/plantdoc'],
  '/api/v1/models/plantdoc/pathogens': ['/api/models/plantdoc/pathogens'],
};

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const supabaseToken = await getSupabaseAccessToken().catch(() => null);
  const firebaseToken = supabaseToken ? null : await getFreshIdToken().catch(() => null);
  const token = supabaseToken || firebaseToken;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  } else {
    headers.set('X-BloomGuard-Client', getCustomerSessionId());
  }

  const targetUrl = resolveApiUrl(path);
  const isCrossOrigin = targetUrl !== path && /^https?:\/\//i.test(targetUrl);

  const attemptFetch = async (url: string): Promise<Response> => fetch(url, { ...options, headers });

  let res: Response | null = null;
  let lastNetworkErr: any = null;

  try {
    res = await attemptFetch(targetUrl);
    if (isCrossOrigin && (res.status === 404 || res.status === 405 || res.status >= 500)) {
      const localRes = await attemptFetch(path).catch(() => null);
      if (localRes && (localRes.ok || (localRes.status !== 404 && localRes.status < 500))) {
        res = localRes;
      } else if (res.status === 404 && localRes && localRes.status !== 404) {
        res = localRes;
      }
    }
  } catch (networkErr) {
    lastNetworkErr = networkErr;
    if (isCrossOrigin && (typeof navigator === 'undefined' || navigator.onLine)) {
      try {
        res = await attemptFetch(path);
        lastNetworkErr = null;
      } catch (localErr) {
        lastNetworkErr = localErr;
      }
    }
  }

  // If still HTTP 404 or 405, probe known Express route aliases before giving up
  const cleanPath = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (res && (res.status === 404 || res.status === 405) && ROUTE_ALIASES[cleanPath]) {
    const querySuffix = path.includes('?') ? path.slice(path.indexOf('?')) : '';
    for (const alias of ROUTE_ALIASES[cleanPath]) {
      const aliasWithQuery = `${alias}${querySuffix}`;
      const aliasSameOrigin = await attemptFetch(aliasWithQuery).catch(() => null);
      if (aliasSameOrigin && aliasSameOrigin.status !== 404 && aliasSameOrigin.status !== 405) {
        res = aliasSameOrigin;
        break;
      }
      if (isCrossOrigin) {
        const aliasRemote = await attemptFetch(resolveApiUrl(aliasWithQuery)).catch(() => null);
        if (aliasRemote && aliasRemote.status !== 404 && aliasRemote.status !== 405) {
          res = aliasRemote;
          break;
        }
      }
    }
  }

  if (!res) {
    const err = new Error(lastNetworkErr?.message || 'Network request failed');
    (err as any).isNetworkError = true;
    throw err;
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const hasBackendJsonMsg = Boolean(data?.error || data?.message);
    const err = new Error(data?.error || data?.message || `HTTP ${res.status}`);
    (err as any).status = res.status;
    (err as any).code = data?.code;
    (err as any).isHttpError = true;
    (err as any).isEndpointNotFound = res.status === 404 || res.status === 405;
    (err as any).isStatic404 = (res.status === 404 || res.status === 405) && !hasBackendJsonMsg;
    throw err;
  }
  return data as T;
}

export function downloadIcsReminder(params: { title: string; notes?: string; dueDate: string }) {
  const cleanDate = params.dueDate.replace(/-/g, '');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BloomGuard AI//Field Reminder//EN',
    'BEGIN:VEVENT',
    `UID:bloomguard-${Date.now()}@bloomguard.local`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `DTSTART:${cleanDate}T080000`,
    `DTEND:${cleanDate}T083000`,
    `SUMMARY:${params.title.replace(/\r?\n/g, ' ')}`,
    `DESCRIPTION:${(params.notes || 'BloomGuard AI flower cluster re-inspection').replace(/\r?\n/g, ' ')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bloomguard-followup-${params.dueDate}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function safeExternalUrl(rawUrl?: string | null): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function deleteObservation(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/observations/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteAllObservations() {
  return apiFetch<{ deleted: boolean; deletedCount: number }>('/api/v1/observations', {
    method: 'DELETE',
  });
}

export async function submitObservationFeedback(
  id: number,
  rating: 'accurate' | 'partially_right' | 'wrong',
  comment?: string
) {
  return apiFetch<{ observation: any; queuedForReview?: boolean }>(`/api/v1/observations/${id}/feedback`, {
    method: 'PATCH',
    body: JSON.stringify({ rating, comment }),
  });
}

export async function assignObservationToPlot(id: number, plotId: number) {
  return apiFetch<{ observation: any }>(`/api/v1/observations/${id}/plot`, {
    method: 'PATCH',
    body: JSON.stringify({ plotId }),
  });
}

export async function deleteFollowUp(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/follow-ups/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteAllFollowUps() {
  return apiFetch<{ deleted: boolean; deletedCount: number }>('/api/v1/follow-ups', {
    method: 'DELETE',
  });
}

export async function deleteFarm(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/farms/${id}`, {
    method: 'DELETE',
  });
}

export async function deletePlot(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/plots/${id}`, {
    method: 'DELETE',
  });
}

export async function deletePlant(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/plants/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteInvestigation(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/investigations/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteAllInvestigations() {
  return apiFetch<{ deleted: boolean; deletedCount: number }>('/api/v1/investigations', {
    method: 'DELETE',
  });
}

export async function deleteScoutingSession(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/scouting-sessions/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteAllScoutingSessions() {
  return apiFetch<{ deleted: boolean; deletedCount: number }>('/api/v1/scouting-sessions', {
    method: 'DELETE',
  });
}

export async function deleteExpertCase(id: number) {
  return apiFetch<{ deleted: boolean; id: number }>(`/api/v1/expert-cases/${id}`, {
    method: 'DELETE',
  });
}

export async function deleteMyData() {
  return apiFetch<{ deleted: boolean; deletedCounts?: Record<string, number> }>('/api/v1/me/data', {
    method: 'DELETE',
  });
}

export async function getFarmEarlyWarnings() {
  return apiFetch<{ alerts: any[]; windowDays?: number }>('/api/v1/farms/early-warning');
}

export async function getExpertCaseDetails(id: number) {
  return apiFetch<{
    expertCase: any;
    observation: any;
    plot: any;
    plantHistory: any[];
  }>(`/api/v1/expert-cases/${id}`);
}

export async function getFlowerDatasetStatus() {
  return apiFetch<any>('/api/v1/flower-dataset/status');
}

export async function prepareFlowerDataset() {
  return apiFetch<any>('/api/v1/flower-dataset/prepare', {
    method: 'POST',
  });
}

