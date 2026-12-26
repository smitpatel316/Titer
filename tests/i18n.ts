/// <reference types="node" />
// Q6-6 Phase 1 regression tests: lightweight zero-dep i18n foundation.
// Run: node --import tsx tests/i18n.ts
import { deepStrictEqual, strictEqual } from "node:assert/strict";
import {
  getLocale,
  loadSavedLocale,
  LOCALE_STORAGE_KEY,
  onLocaleChange,
  resolveLocale,
  setLocale,
  SUPPORTED_LOCALES,
  t,
} from "../src/lib/i18n";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

const memStorage = () => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    dump: map,
  };
};

check("SUPPORTED_LOCALES and BCP-47 resolveLocale work cleanly", () => {
  deepStrictEqual([...SUPPORTED_LOCALES], ["en", "de", "es", "zh"]);
  strictEqual(resolveLocale("en-US"), "en");
  strictEqual(resolveLocale("de-DE"), "de");
  strictEqual(resolveLocale("DE_AT"), "de");
  strictEqual(resolveLocale("fr-FR"), "en");
  strictEqual(resolveLocale(null), "en");
});

check("translations, fallback to en, missing-key passthrough, and interpolation", () => {
  strictEqual(t("menu.file", undefined, "en"), "File");
  strictEqual(t("menu.file", undefined, "de"), "Datei");
  // Deliberately absent in de.json -> falls back cleanly to en.json
  strictEqual(t("status.error", { message: "boom" }, "de"), "Error: boom");
  // Absent everywhere -> raw key
  strictEqual(t("nonexistent.key", undefined, "de"), "nonexistent.key");
  // Safe interpolation without $ backreference hazards
  strictEqual(t("status.running", { name: "$& ANOVA" }, "de"), "$& ANOVA läuft…");
});

check("setLocale, loadSavedLocale, and listener notifications work cleanly", () => {
  const store = memStorage();
  const seen: string[] = [];
  const off = onLocaleChange((loc) => seen.push(loc));
  setLocale("de-CH", store);
  strictEqual(getLocale(), "de");
  strictEqual(store.dump.get(LOCALE_STORAGE_KEY), "de");
  deepStrictEqual(seen, ["de"]);
  off();
  setLocale("en", store);
  strictEqual(getLocale(), "en");
  deepStrictEqual(seen, ["de"]); // unsubscribed

  store.setItem(LOCALE_STORAGE_KEY, "de");
  strictEqual(loadSavedLocale(store), "de");
  setLocale("en", store);
});

console.log(`\n${passed}/${passed} checks passed.`);
