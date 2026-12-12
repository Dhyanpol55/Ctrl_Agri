import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { type Language, t } from '../shared/translations.ts';

export const PWAInstallButton: React.FC<{ language?: Language }> = ({ language = 'en' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="btn-primary whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" />
        <span>{t(language, 'installApp')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="btn-secondary whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          <span>{t(language, 'installOnIos')}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-6 shadow-xl text-[#13261E]">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-base font-bold">
                  {t(language, 'iosInstallTitle')}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="btn-ghost min-w-[44px] shrink-0"
                  aria-label="Close install instructions"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="mt-3 text-sm text-stone-700 leading-relaxed space-y-1">
                <span className="block">{t(language, 'iosStep1')}</span>
                <span className="block">{t(language, 'iosStep2')}</span>
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="btn-primary mt-5 w-full"
              >
                {t(language, 'gotIt')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
