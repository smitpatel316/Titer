import { expect, test } from "./fixtures";
test("YeastTwoHybridMatingDialog switches tabs, validates diploids, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/yeast-two-hybrid-mating.html");
  await expect(page.getByTestId("y2h-output")).toContainText("Efficiency=10.0%", { timeout: 25_000 });
  await page.getByTestId("y2h-dip").fill("-1");
  await expect(page.getByTestId("y2h-error")).toBeVisible();
  await page.getByTestId("y2h-dip").fill("5e6");
  await page.getByTestId("y2h-tab-library-screen-coverage").click();
  await expect(page.getByTestId("y2h-output")).toContainText("Coverage=3.0×");
  await page.getByTestId("y2h-tab-three-at-titration").click();
  await expect(page.getByTestId("y2h-output")).toContainText("3-AT=250 µL");
  await page.getByTestId("y2h-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("3-AT Autoactivation Plate Prep,Value");
});
