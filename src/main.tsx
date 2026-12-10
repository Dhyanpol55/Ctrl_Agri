import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

import { isGmpQuotaError, notifyGmpQuotaExceeded } from './lib/gmpQuota.ts';

// Tier 1 Maps Quota Defense: listen for global Google Maps quota/auth failures
(window as any).gm_authFailure = () => {
  notifyGmpQuotaExceeded();
};

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  origConsoleError(...args);
  if (args.some((arg) => isGmpQuotaError(arg))) {
    notifyGmpQuotaExceeded();
  }
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
