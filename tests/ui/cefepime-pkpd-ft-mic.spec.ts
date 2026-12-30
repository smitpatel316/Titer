import { expect, test } from "./fixtures";
test("CefepimePkpdFtMicDialog switches tabs, validates CrCl, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cefepime-pkpd-ft-mic.html");
  await expect(page.getByTestId("cef-output")).toContainText("fT>MIC=", { timeout: 25_000 });
  await page.getByTestId("cef-crcl").fill("0");
  await expect(page.getByTestId("cef-error")).toBeVisible();
  await page.getByTestId("cef-crcl").fill("80");
  await page.getByTestId("cef-tab-cefepime-renal-regimen").click();
  await expect(page.getByTestId("cef-output")).toContainText("2 g q8h");
  await page.getByTestId("cef-tab-cefepime-neurotox-trough").click();
  await expect(page.getByTestId("cef-output")).toContainText("Watch (>20 mg/L)");
  await page.getByTestId("cef-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cefepime Neurotoxicity Check,Value");
});
