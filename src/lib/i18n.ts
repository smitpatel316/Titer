// Lightweight zero-dependency i18n foundation (Roadmap Q6-6 Phases 1–2).
//
// Keeps English as the authoritative fallback catalog so untranslated keys
// cleanly fall back to `en` and missing keys pass through verbatim.
import enCatalog from "../locales/en.json";
import deCatalog from "../locales/de.json";
import esCatalog from "../locales/es.json";
import zhCatalog from "../locales/zh.json";

export type LocaleCode = "en" | "de" | "es" | "zh";
export const SUPPORTED_LOCALES: readonly LocaleCode[] = ["en", "de", "es", "zh"];
export const LOCALE_LABELS: Record<LocaleCode, string> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  zh: "简体中文",
};
export const LOCALE_STORAGE_KEY = "titer.ui.locale";

const CATALOGS: Record<LocaleCode, Record<string, string>> = {
  en: enCatalog,
  de: deCatalog,
  es: esCatalog,
  zh: zhCatalog,
};

let currentLocale: LocaleCode = "en";
const listeners = new Set<(locale: LocaleCode) => void>();

/** Normalize BCP-47 locale tags ("de-DE" -> "de", "zh-CN" -> "zh", unknown -> "en"). */
export function resolveLocale(input?: string | null): LocaleCode {
  if (!input) return "en";
  const base = input.trim().toLowerCase().split(/[-_]/)[0];
  if (base === "de" || base === "es" || base === "zh") return base;
  return "en";
}

/** Return the active UI locale. */
export function getLocale(): LocaleCode {
  return currentLocale;
}

/** Update the active UI locale, optionally persisting to localStorage, and notify listeners. */
export function setLocale(
  code: string,
  storage?: Pick<Storage, "setItem"> | null,
): LocaleCode {
  const next = resolveLocale(code);
  currentLocale = next;
  try {
    storage?.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // Ignore storage quota/privacy errors.
  }
  for (const fn of listeners) fn(next);
  return next;
}

/** Load a previously saved locale from storage (defaults to "en"). */
export function loadSavedLocale(storage?: Pick<Storage, "getItem"> | null): LocaleCode {
  try {
    const saved = storage?.getItem(LOCALE_STORAGE_KEY);
    currentLocale = resolveLocale(saved);
  } catch {
    currentLocale = "en";
  }
  return currentLocale;
}

/** Subscribe to locale changes; returns an unsubscribe function. */
export function onLocaleChange(listener: (locale: LocaleCode) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Translate `key` in `locale` (or active locale), falling back to `en` then raw `key`. */
export function t(
  key: string,
  params?: Record<string, string | number>,
  locale: LocaleCode = currentLocale,
): string {
  const template = CATALOGS[locale]?.[key] ?? CATALOGS.en[key] ?? key;
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}
