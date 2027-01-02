import { expect, test } from "./fixtures";

test("SilhouetteClusterScorePanel computes s, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/silhouette-cluster-score.html");
  await expect(page.getByTestId("sil-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("sil-output")).toContainText("Strong structure");
  await page.getByTestId("sil-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Cluster rows").fill("1\n2");
  await expect(page.getByTestId("sil-error")).toBeVisible();
});
