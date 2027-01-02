import { expect, test } from "./fixtures";

test("ClarkEvansNnIndexPanel computes R/z/p, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/clark-evans-nn-index.html");
  await expect(page.getByTestId("ce-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ce-output")).toContainText("clustered");
  await page.getByTestId("ce-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Point count").fill("1");
  await expect(page.getByTestId("ce-error")).toBeVisible();
});
