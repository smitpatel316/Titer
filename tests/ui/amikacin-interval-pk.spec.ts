import { expect, test } from "./fixtures";
test("AmikacinIntervalPkDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/amikacin-interval-pk.html");
  await expect(page.getByTestId("amk-output")).toContainText("Dose=1050 mg", { timeout: 25_000 });
  await page.getByTestId("amk-wt").fill("0");
  await expect(page.getByTestId("amk-error")).toBeVisible();
  await page.getByTestId("amk-wt").fill("70");
  await page.getByTestId("amk-tab-amik-two-point-ke").click();
  await expect(page.getByTestId("amk-output")).toContainText("t½=3.00 h");
  await page.getByTestId("amk-tab-amik-cmax-mic").click();
  await expect(page.getByTestId("amk-output")).toContainText("Ratio=10.0");
  await page.getByTestId("amk-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Amikacin Cmax / MIC Target,Value");
});
