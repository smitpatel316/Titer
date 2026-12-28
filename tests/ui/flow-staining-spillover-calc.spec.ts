import { expect, test } from "./fixtures";

test("FlowStainingSpilloverDialog computes, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/flow-staining-spillover-calc.html");
  await expect(page.getByTestId("flowss-si")).toBeVisible({ timeout: 25_000 });
  await page.getByTestId("flowss-insert-btn").click();
  await expect(page.locator("#created")).not.toHaveText("none");
  await page.getByTestId("flowss-pos").fill("100");
  await expect(page.getByTestId("flowss-error")).toBeVisible();
});
