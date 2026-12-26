/// <reference types="node" />
// Q6-6b regression tests: es/zh locale packs, fallback preservation, and locale-safe formatters.
// Run: node --import tsx tests/i18n-format.ts
import { ok, strictEqual } from "node:assert/strict";
import { resolveLocale, setLocale, SUPPORTED_LOCALES, t } from "../src/lib/i18n";
import { formatLocalizedDate, formatLocalizedNumber } from "../src/lib/i18n-format";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("SUPPORTED_LOCALES includes en, de, es, zh and resolves BCP-47 tags", () => {
  strictEqual(SUPPORTED_LOCALES.length, 4);
  strictEqual(resolveLocale("es-MX"), "es");
  strictEqual(resolveLocale("zh-CN"), "zh");
  strictEqual(resolveLocale("de-AT"), "de");
  strictEqual(resolveLocale("fr-FR"), "en");
});

check("translations work across all 4 locales and de keeps English fallback for status.error", () => {
  strictEqual(t("menu.file", undefined, "es"), "Archivo");
  strictEqual(t("menu.file", undefined, "zh"), "文件");
  strictEqual(t("dialog.exportTitle", undefined, "de"), "Diagramm exportieren");
  strictEqual(t("status.error", { message: "boom" }, "de"), "Error: boom");
});

check("formatLocalizedNumber and formatLocalizedDate honor active/explicit locale", () => {
  setLocale("en");
  strictEqual(formatLocalizedNumber(1234.5, { minimumFractionDigits: 1 }), "1,234.5");
  strictEqual(formatLocalizedNumber(1234.5, { locale: "de", minimumFractionDigits: 1 }), "1.234,5");
  strictEqual(formatLocalizedNumber(1234.5, { locale: "es", minimumFractionDigits: 1 }).includes(","), true);
  strictEqual(formatLocalizedNumber(NaN), "NaN");

  const d = new Date("2026-12-25T12:00:00Z");
  ok(formatLocalizedDate(d, { locale: "en", timeZone: "UTC" }).includes("2026"));
  ok(formatLocalizedDate(d, { locale: "zh", timeZone: "UTC" }).includes("2026"));
  setLocale("en");
});

console.log(`\n${passed}/${passed} checks passed.`);
