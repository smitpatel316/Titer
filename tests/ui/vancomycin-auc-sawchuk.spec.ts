import { expect, test } from "./fixtures";
test("VancomycinAucSawchukDialog switches tabs, validates C1, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/vancomycin-auc-sawchuk.html");
  await expect(page.getByTestId("vanco-output")).toContainText("t1/2=8.00 hr", { timeout: 25_000 });
  await page.getByTestId("vanco-c1").fill("10");
  await expect(page.getByTestId("vanco-error")).toBeVisible();
  await page.getByTestId("vanco-c1").fill("30");
  await page.getByTestId("vanco-tab-two-sample-auc24").click();
  await expect(page.getByTestId("vanco-output")).toContainText("AUC24=");
  await page.getByTestId("vanco-tab-dose-for-target-auc").click();
  await expect(page.getByTestId("vanco-output")).toContainText("Dose=2500 mg/day");
  await page.getByTestId("vanco-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Target AUC₂₄ Dose Adjustment,Value");
});
