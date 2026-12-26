import { expect, test } from "./fixtures";

test("StylePresetPicker applies preset to selected subset, undoes, and validates imports", async ({ page }) => {
  await page.goto("/tests/ui/style-preset-picker.html");
  await expect(page.getByRole("heading", { name: "Graph Style Presets & Lab Themes" })).toBeVisible();
  await expect(page.getByTestId("style-preset-card-nature-print")).toBeVisible();

  await page.getByTestId("style-preset-card-nature-print").click();
  await page.getByTestId("style-preset-graph-g2").uncheck();
  await page.getByTestId("style-preset-apply").click();
  await expect(page.locator("#sizes")).toHaveText("g1:9,g2:12");

  await page.getByTestId("style-preset-undo").click();
  await expect(page.locator("#sizes")).toHaveText("g1:12,g2:12");

  await page.getByText("Import .titer-style.json").click();
  await page
    .getByTestId("style-preset-import-input")
    .fill(JSON.stringify({ schemaVersion: 1, id: "bad", name: "Bad", options: { xScale: "log" } }));
  await page.getByTestId("style-preset-import-submit").click();
  await expect(page.getByTestId("style-preset-import-error")).toContainText("xScale");

  await page
    .getByTestId("style-preset-import-input")
    .fill(JSON.stringify({ schemaVersion: 1, id: "lab-custom", name: "Lab Custom", options: { fontSize: 13 } }));
  await page.getByTestId("style-preset-import-submit").click();
  await expect(page.locator("#imported")).toHaveText("lab-custom");
  await expect(page.getByTestId("style-preset-card-lab-custom")).toBeVisible();
});
