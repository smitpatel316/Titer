import { expect, test } from "./fixtures";

test("LindellRwgStarPanel computes r*_WG(J), validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lindell-rwg-star.html");
  await expect(page.getByTestId("lindell-rwg-star-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("lrwg-output")).toContainText("r*_WG(J)=");
  await page.getByTestId("lrwg-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Discrete scale points").fill("1");
  await expect(page.getByTestId("lrwg-error")).toBeVisible();
});
