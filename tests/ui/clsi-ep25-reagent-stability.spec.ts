import { expect, test } from "./fixtures";
test("ClsiEp25ReagentStabilityPanel computes slope & drift, validates limit, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clsi-ep25-reagent-stability.html");
  await expect(page.getByTestId("ep25-output")).toContainText("PASS", { timeout: 25_000 });
  await page.getByTestId("ep25-limit").fill("-1");
  await expect(page.getByTestId("ep25-error")).toBeVisible();
  await page.getByTestId("ep25-limit").fill("5");
  await expect(page.getByTestId("ep25-output")).toContainText("Slope=");
  await page.getByTestId("ep25-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("CLSI EP25 Stability Metric,Value,Verdict / Note");
});
