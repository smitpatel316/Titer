import { expect, test } from "./fixtures";
test("CochranCOutlierVarPanel computes C & p, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cochran-c-outlier-var.html");
  await expect(page.getByTestId("cc-output")).toContainText("C=", { timeout: 25_000 });
  await page.getByTestId("cc-input").fill("1 2 3");
  await expect(page.getByTestId("cc-error")).toBeVisible();
  await page.getByTestId("cc-input").fill("10 11 10 9\n12 11 13 12\n2 10 18 26");
  await expect(page.getByTestId("cc-output")).toContainText("p=");
  await page.getByTestId("cc-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Cochran's C Variance Test,Value,Note");
});
