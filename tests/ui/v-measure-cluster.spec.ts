import { expect, test } from "./fixtures";

test("VMeasureClusterPanel computes V/h/c/NMI, validates beta, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/v-measure-cluster.html");
  await expect(page.getByTestId("vm-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("vm-output")).toContainText("NMI=");
  await page.getByTestId("vm-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Beta weight").fill("0");
  await expect(page.getByTestId("vm-error")).toBeVisible();
});
