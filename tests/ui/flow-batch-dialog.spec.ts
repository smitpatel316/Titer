import { expect, test } from "./fixtures";

test("FlowBatchDialog flags low-event tube, clears warning when excluded, and emits summary table", async ({ page }) => {
  await page.goto("/tests/ui/flow-batch-dialog.html");
  await expect(page.getByRole("heading", { name: "Batch FCS Gating Summary" })).toBeVisible();
  await expect(page.getByTestId("flow-batch-counts")).toContainText("2 included, 0 excluded");
  await expect(page.getByTestId("flow-batch-warnings")).toContainText("Low_1");

  await page.getByTestId("flow-batch-check-Low_1").uncheck();
  await expect(page.getByTestId("flow-batch-counts")).toContainText("1 included, 1 excluded");
  await expect(page.getByTestId("flow-batch-warnings")).toHaveCount(0);

  await page.getByTestId("flow-batch-create").click();
  await expect(page.locator("#created")).toHaveText("Ctrl_1");
});
