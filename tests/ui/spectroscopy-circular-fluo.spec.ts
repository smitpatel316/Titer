import { expect, test } from "./fixtures";
test("SpectroscopyCircularFluoDialog switches tabs, validates Φ_ref, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spectroscopy-circular-fluo.html");
  await expect(page.getByTestId("fluo-output")).toContainText("0.648", { timeout: 25_000 });
  await page.getByTestId("fluo-tab-stern-volmer").click();
  await expect(page.getByTestId("fluo-output")).toContainText("K_SV:");
  await page.getByTestId("fluo-tab-inner-filter").click();
  await expect(page.getByTestId("fluo-output")).toContainText("F_corr:");
  await page.getByTestId("fluo-tab-quantum-yield").click();
  await page.getByTestId("fluo-phiref").fill("1.5");
  await expect(page.getByTestId("fluo-error")).toBeVisible();
  await page.getByTestId("fluo-phiref").fill("0.54");
  await page.getByTestId("fluo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Parameter,Value");
});