// Display-only locale-safe number and date formatters (Roadmap Q6-6b).
// Never mutates internal numeric parsing or serialized project data.
import { getLocale, type LocaleCode } from "./i18n";

const BCP47_MAP: Record<LocaleCode, string> = {
  en: "en-US",
  de: "de-DE",
  es: "es-ES",
  zh: "zh-CN",
};

/** Format a finite number using the active or explicit UI locale (non-finite passes through). */
export function formatLocalizedNumber(
  value: number,
  opts?: Intl.NumberFormatOptions & { locale?: LocaleCode },
): string {
  if (!Number.isFinite(value)) return String(value);
  const { locale = getLocale(), ...intlOpts } = opts ?? {};
  return new Intl.NumberFormat(BCP47_MAP[locale], intlOpts).format(value);
}

/** Format a Date or timestamp using the active or explicit UI locale. */
export function formatLocalizedDate(
  date: Date | number,
  opts?: Intl.DateTimeFormatOptions & { locale?: LocaleCode },
): string {
  const { locale = getLocale(), ...intlOpts } = opts ?? {};
  const d = typeof date === "number" ? new Date(date) : date;
  return new Intl.DateTimeFormat(BCP47_MAP[locale], intlOpts).format(d);
}
