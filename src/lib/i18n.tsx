import React, { createContext, useContext, useMemo } from 'react';
import { type Language, t as translateKey, type TranslationVars } from '../shared/translations.ts';

export interface I18nContextValue {
  lang: Language;
  setLang: (next: Language) => void;
  t: (key: string, vars?: TranslationVars) => string;
}

const LanguageContext = createContext<I18nContextValue>({
  lang: 'en',
  setLang: () => {},
  t: (key, vars) => translateKey('en', key, vars),
});

interface LanguageProviderProps {
  lang: Language;
  setLang: (next: Language) => void;
  children: React.ReactNode;
}

export const LanguageProvider: React.FC<LanguageProviderProps> = ({ lang, setLang, children }) => {
  const value = useMemo<I18nContextValue>(
    () => ({
      lang,
      setLang,
      t: (key: string, vars?: TranslationVars) => translateKey(lang, key, vars),
    }),
    [lang, setLang]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(LanguageContext);
}
