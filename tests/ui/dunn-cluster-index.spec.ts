import { expect, test } from "./fixtures";

test("DunnClusterIndexPanel computes D, switches linkage, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/dunn-cluster-index.html");
  await expect(page.getByTestId("dunn-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("dunn-output")).toContainText("k=3");
  await page.getByLabel("Inter-cluster separation metric").selectOption("centroid");
  await expect(page.getByTestId("dunn-output")).toContainText("D=");
  await page.getByTestId("dunn-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Cluster rows").fill("1, 1\n5, 5");
  await expect(page.getByTestId("dunn-error")).toBeVisible();
});
