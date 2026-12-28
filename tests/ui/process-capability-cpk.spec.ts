import { expect, test } from "./fixtures";
test("ProcessCapabilityCpkPanel computes Cpk/Ppk/PPM, validates USL>LSL, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/process-capability-cpk.html");
  await expect(page.getByTestId("cpk-output")).toContainText("PPM", { timeout: 25_000 });
  await page.getByTestId("cpk-usl").fill("90");
  await expect(page.getByTestId("cpk-error")).toBeVisible();
  await page.getByTestId("cpk-usl").fill("101.5");
  await page.getByTestId("cpk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Index / Metric,Value,Note");
});