import { setLocale, t } from "../../src/lib/i18n";

const enFile = t("menu.file", undefined, "en");
setLocale("de-DE");
const deFile = t("menu.file");
const fallbackErr = t("status.error", { message: "bad input" });
setLocale("en");
document.getElementById("result")!.textContent = JSON.stringify({
  enFile,
  deFile,
  fallbackErr,
});
