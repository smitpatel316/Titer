import { expect, test } from "./fixtures";
test("CronbachMcdonaldOmegaPanel computes omega/alpha, validates matrix, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cronbach-mcdonald-omega.html");
  await expect(page.getByTestId("omega-output")).toContainText("ω_t=", { timeout: 25_000 });
  await page.getByTestId("omega-input").fill("1,2\n3,4");
  await expect(page.getByTestId("omega-error")).toBeVisible();
  await page.getByTestId("omega-input").fill("Q1,Q2,Q3\n4,4,5\n2,3,2\n5,4,5\n3,3,2\n1,2,1");
  await page.getByTestId("omega-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric / Item,Estimate,Detail");
});