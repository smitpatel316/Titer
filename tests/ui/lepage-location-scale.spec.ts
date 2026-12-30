import { expect, test } from "./fixtures";
test("LepageLocationScalePanel computes D & p, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/lepage-location-scale.html");
  await expect(page.getByTestId("lepage-output")).toContainText("D=", { timeout: 25_000 });
  await page.getByTestId("lepage-input").fill("bad");
  await expect(page.getByTestId("lepage-error")).toBeVisible();
  await page.getByTestId("lepage-input").fill("1 2 3 4 5 6\n10 11 12 13 14 15");
  await expect(page.getByTestId("lepage-output")).toContainText("p=");
  await page.getByTestId("lepage-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Lepage Test Component,Statistic,Note");
});
