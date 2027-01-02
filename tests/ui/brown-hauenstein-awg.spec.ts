import { expect, test } from "./fixtures";

test("BrownHauensteinAwgPanel computes a_WG, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brown-hauenstein-awg.html");
  await expect(page.getByTestId("brown-hauenstein-awg-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("bhawg-output")).toContainText("a_WG=");
  await page.getByTestId("bhawg-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Rater scores").fill("5 5 5");
  await expect(page.getByTestId("bhawg-error")).toBeVisible();
});
