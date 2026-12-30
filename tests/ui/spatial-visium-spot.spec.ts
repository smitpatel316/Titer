import { expect, test } from "./fixtures";
test("SpatialVisiumSpotDialog switches tabs, validates area, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spatial-visium-spot.html");
  await expect(page.getByTestId("vis-output")).toContainText("Spots=2954", { timeout: 25_000 });
  await page.getByTestId("vis-area").fill("0");
  await expect(page.getByTestId("vis-error")).toBeVisible();
  await page.getByTestId("vis-area").fill("25");
  await page.getByTestId("vis-tab-visium-read-budget").click();
  await expect(page.getByTestId("vis-output")).toContainText("Reads=125.0 M");
  await page.getByTestId("vis-tab-visium-tissue-area").click();
  await expect(page.getByTestId("vis-output")).toContainText("Area=42.25 mm²");
  await page.getByTestId("vis-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Capture Window Fit,Value");
});
