import { expect, test } from "./fixtures";
test("MerfishSeqfishPanelDialog switches tabs, validates bits, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/merfish-seqfish-panel.html");
  await expect(page.getByTestId("merfish-output")).toContainText("Bound=72", { timeout: 25_000 });
  await page.getByTestId("merfish-bits").fill("4");
  await expect(page.getByTestId("merfish-error")).toBeVisible();
  await page.getByTestId("merfish-bits").fill("16");
  await page.getByTestId("merfish-tab-merfish-imaging").click();
  await expect(page.getByTestId("merfish-output")).toContainText("Frames=11200");
  await page.getByTestId("merfish-tab-merfish-storage").click();
  await expect(page.getByTestId("merfish-output")).toContainText("GiB");
  await page.getByTestId("merfish-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("MERFISH Storage Metric,Value");
});
