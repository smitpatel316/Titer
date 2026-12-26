// Accessible language selector synchronized with src/lib/i18n.ts (Roadmap Q6-6b).
import { useEffect, useState } from "react";
import {
  getLocale,
  LOCALE_LABELS,
  onLocaleChange,
  setLocale,
  SUPPORTED_LOCALES,
  t,
  type LocaleCode,
} from "../lib/i18n";

export interface LocaleSelectProps {
  id?: string;
  onChange?: (locale: LocaleCode) => void;
}

export function LocaleSelect({ id = "locale-select", onChange }: LocaleSelectProps) {
  const [locale, setLocal] = useState<LocaleCode>(() => getLocale());

  useEffect(() => {
    return onLocaleChange((next) => setLocal(next));
  }, []);

  const handleChange = (next: string) => {
    const resolved = setLocale(next);
    onChange?.(resolved);
  };

  return (
    <label htmlFor={id} className="inline-flex items-center gap-2 text-small">
      <span>{t("locale.label", undefined, locale)}</span>
      <select
        id={id}
        value={locale}
        onChange={(e) => handleChange(e.target.value)}
        className="h-7 rounded border border-separator bg-control px-2 outline-none focus:ring-2 focus:ring-accent"
      >
        {SUPPORTED_LOCALES.map((code) => (
          <option key={code} value={code}>
            {LOCALE_LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
