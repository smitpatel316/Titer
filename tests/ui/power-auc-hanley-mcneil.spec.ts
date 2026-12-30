import { expect, test } from "./fixtures";
test("PowerAucHanleyMcneilPanel solves sample size, validates AUC, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-auc-hanley-mcneil.html");
  await expect(page.getByTestId("hm-output")).toContainText("nPos=", { timeout: 25_000 });
  await page.getByTestId("hm-auc1").fill("0.4");
  await expect(page.getByTestId("hm-error")).toBeVisible();
  await page.getByTestId("hm-auc1").fill("0.80");
  await expect(page.getByTestId("hm-output")).toContainText("N=");
  await page.getByTestId("hm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Hanley-McNeil AUC Sample Size,Value,Note");
});
