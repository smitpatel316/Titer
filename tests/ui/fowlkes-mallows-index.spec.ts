import { expect, test } from "./fixtures";

test("FowlkesMallowsIndexPanel computes FM/ARI/RI, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/fowlkes-mallows-index.html");
  await expect(page.getByTestId("fm-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("fm-output")).toContainText("N=140");
  await page.getByTestId("fm-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Clustering contingency matrix").fill("1, 0\n0, 1");
  await expect(page.getByTestId("fm-error")).toBeVisible();
});
