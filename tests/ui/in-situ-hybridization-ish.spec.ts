import { expect, test } from "./fixtures";
test("InSituHybridizationIshDialog switches tabs, validates target, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/in-situ-hybridization-ish.html");
  await expect(page.getByTestId("ish-output")).toContainText("Probe=10.0 µL", { timeout: 25_000 });
  await page.getByTestId("ish-target").fill("2000");
  await expect(page.getByTestId("ish-error")).toBeVisible();
  await page.getByTestId("ish-target").fill("50");
  await page.getByTestId("ish-tab-ish-formamide-tm").click();
  await expect(page.getByTestId("ish-output")).toContainText("Tm=49.5 °C");
  await page.getByTestId("ish-tab-ish-snr-calc").click();
  await expect(page.getByTestId("ish-output")).toContainText("SNR=40.0");
  await page.getByTestId("ish-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("ISH / FISH Signal Quality,Value");
});
