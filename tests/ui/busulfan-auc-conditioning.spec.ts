import { expect, test } from "./fixtures";
test("BusulfanAucConditioningDialog switches tabs, validates weight, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/busulfan-auc-conditioning.html");
  await expect(page.getByTestId("bu-output")).toContainText("Dose=224.0 mg", { timeout: 25_000 });
  await page.getByTestId("bu-wt").fill("0");
  await expect(page.getByTestId("bu-error")).toBeVisible();
  await page.getByTestId("bu-wt").fill("70");
  await page.getByTestId("bu-tab-bu-auc-adjust").click();
  await expect(page.getByTestId("bu-output")).toContainText("New=256.0 mg");
  await page.getByTestId("bu-tab-bu-cumulative-exposure").click();
  await expect(page.getByTestId("bu-output")).toContainText("Cum=78.82 mg·h/L");
  await page.getByTestId("bu-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Busulfan Cumulative Exposure,Value");
});
