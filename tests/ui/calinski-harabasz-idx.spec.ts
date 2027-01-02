import { expect, test } from "./fixtures";

test("CalinskiHarabaszIdxPanel computes CH, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/calinski-harabasz-idx.html");
  await expect(page.getByTestId("ch-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ch-output")).toContainText("k=3");
  await page.getByTestId("ch-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Cluster rows").fill("1\n2");
  await expect(page.getByTestId("ch-error")).toBeVisible();
});
