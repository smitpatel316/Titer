import { expect, test } from "./fixtures";
test("PowerNoninferiorityMeansPanel computes N & power, validates margin, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/power-noninferiority-means.html");
  await expect(page.getByTestId("pni-output")).toContainText("n₁=", { timeout: 25_000 });
  await page.getByTestId("pni-sd").fill("-5");
  await expect(page.getByTestId("pni-error")).toBeVisible();
  await page.getByTestId("pni-sd").fill("10");
  await expect(page.getByTestId("pni-output")).toContainText("Power=");
  await page.getByTestId("pni-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Non-Inferiority Means Power,Value,Note");
});
