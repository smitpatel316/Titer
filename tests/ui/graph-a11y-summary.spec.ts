import { expect, test } from "./fixtures";

test("GraphA11ySummary exposes semantic summary table with zero added tab stops", async ({ page }) => {
  await page.goto("/tests/ui/graph-a11y-summary.html");

  const table = page.getByRole("table", { name: /Viability Assay/ });
  await expect(table).toBeAttached();
  await expect(page.getByRole("columnheader", { name: "Series" })).toBeAttached();
  await expect(page.getByRole("columnheader", { name: "Mean" })).toBeAttached();
  await expect(page.getByRole("rowheader", { name: "Vehicle" })).toBeAttached();
  await expect(page.getByRole("rowheader", { name: "Drug" })).toBeAttached();
  await expect(page.getByText(/Y axis: Viability \(%\)/)).toBeAttached();

  // Keyboard Tab goes directly from #before to #after with zero extra tab stops.
  await page.locator("#before").focus();
  await page.keyboard.press("Tab");
  await expect(page.locator("#after")).toBeFocused();
});
