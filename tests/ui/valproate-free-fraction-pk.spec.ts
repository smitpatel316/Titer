import { expect, test } from "./fixtures";
test("ValproateFreeFractionPkDialog switches tabs, validates free VPA, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/valproate-free-fraction-pk.html");
  await expect(page.getByTestId("vpa-output")).toContainText("Free=12.5%", { timeout: 25_000 });
  await page.getByTestId("vpa-free").fill("100");
  await expect(page.getByTestId("vpa-error")).toBeVisible();
  await page.getByTestId("vpa-free").fill("10");
  await page.getByTestId("vpa-tab-valproate-albumin-adjust").click();
  await expect(page.getByTestId("vpa-output")).toContainText("Adj=128.0");
  await page.getByTestId("vpa-tab-valproate-loading-dose").click();
  await expect(page.getByTestId("vpa-output")).toContainText("Load=840 mg");
  await page.getByTestId("vpa-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Valproate Loading Dose,Value");
});
