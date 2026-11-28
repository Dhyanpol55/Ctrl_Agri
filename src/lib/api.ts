import { getFreshIdToken } from './firebase.ts';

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

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = await getFreshIdToken().catch(() => null);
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

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      ...options,
      headers,
    });
    if (isCrossOrigin && res.status === 404) {
      res = await fetch(path, { ...options, headers });
    }
  } catch (networkErr) {
    if (isCrossOrigin && (typeof navigator === 'undefined' || navigator.onLine)) {
      res = await fetch(path, { ...options, headers });
    } else {
      throw networkErr;
    }
  }

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `HTTP ${res.status}`);
    (err as any).status = res.status;
    (err as any).code = data?.code;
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
