import { expect, test } from "./fixtures";

test("DaviesBouldinIndexPanel computes DB, switches scatter mode, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/davies-bouldin-index.html");
  await expect(page.getByTestId("db-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("db-output")).toContainText("k=3");
  await page.getByLabel("Intra-cluster scatter metric").selectOption("rms");
  await expect(page.getByTestId("db-output")).toContainText("DB=");
  await page.getByTestId("db-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Cluster rows").fill("2, 2\n1, 3");
  await expect(page.getByTestId("db-error")).toBeVisible();
});
