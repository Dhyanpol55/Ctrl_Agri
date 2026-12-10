const QUOTA_ERROR_PATTERNS = [
  'OverQuotaMapError',
  'QuotaExceededError',
  'You have exceeded your request quota',
  'RESOURCE_EXHAUSTED',
  'OVER_QUERY_LIMIT',
];

export function extractErrorMessage(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const candidate = err as Record<string, unknown>;
    if (typeof candidate.message === 'string' && candidate.message) return candidate.message;
    if (candidate.error && typeof candidate.error === 'object') {
      const nested = candidate.error as Record<string, unknown>;
      if (typeof nested.message === 'string') return nested.message;
    }
    try {
      return JSON.stringify(err);
    } catch {
      return String(err);
    }
  }
  return err == null ? '' : String(err);
}

export function isGmpQuotaError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const candidate = err as Record<string, unknown>;
    if (candidate.status === 429 || candidate.code === 429) return true;
    const code = typeof candidate.code === 'string' ? candidate.code : '';
    const statusText = typeof candidate.status === 'string' ? candidate.status : '';
    if (
      code === 'RESOURCE_EXHAUSTED' ||
      code === 'OVER_QUERY_LIMIT' ||
      statusText === 'RESOURCE_EXHAUSTED' ||
      statusText === 'OVER_QUERY_LIMIT'
    ) {
      return true;
    }
    if (candidate.error && typeof candidate.error === 'object') {
      const nested = candidate.error as Record<string, unknown>;
      if (
        nested.status === 'RESOURCE_EXHAUSTED' ||
        nested.status === 429 ||
        nested.code === 429
      ) {
        return true;
      }
    }
  }
  const msg = extractErrorMessage(err);
  return QUOTA_ERROR_PATTERNS.some((pattern) => msg.includes(pattern));
}

export function notifyGmpQuotaExceeded(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}
