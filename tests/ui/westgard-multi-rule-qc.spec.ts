import { expect, test } from "./fixtures";
test("WestgardMultiRuleQcPanel flags rules, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/westgard-multi-rule-qc.html");
  await expect(page.getByTestId("wg-output")).toContainText("REJECT: 2_2s", { timeout: 25_000 });
  await page.getByTestId("wg-input").fill("0.1");
  await expect(page.getByTestId("wg-error")).toBeVisible();
  await page.getByTestId("wg-input").fill("0.2 -0.5 1.1 2.3 2.5 -0.1");
  await expect(page.getByTestId("wg-output")).toContainText("2_2s");
  await page.getByTestId("wg-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Westgard QC Rule,Status,Type");
});
