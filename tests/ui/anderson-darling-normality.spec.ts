import { expect, test } from "./fixtures";
test("AndersonDarlingNormalityPanel runs battery, validates n, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/anderson-darling-normality.html");
  await expect(page.getByTestId("norm-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("norm-input").fill("1, 2, 3");
  await expect(page.getByTestId("norm-error")).toBeVisible();
  await page.getByTestId("norm-input").fill("2.1, 1.9, 2.4, 2.0, 1.8, 2.2, 2.3, 2.0");
  await page.getByTestId("norm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Test,Statistic,p-value,Verdict");
});
