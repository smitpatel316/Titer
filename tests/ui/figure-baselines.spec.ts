import { expect, test } from "./fixtures";

test("FigureHarmonizeBar selects Nature preset and harmonizes at 183 mm / 518.74 pt", async ({ page }) => {
  await page.goto("/tests/ui/figure-baselines.html");
  await page.getByLabel("Journal preset:").selectOption("nature");
  await expect(page.getByText("183 mm (518.74 pt)")).toBeVisible();
  await page.getByRole("button", { name: "Harmonize Panels" }).click();
  await expect(page.locator("#out")).toHaveText("nature:183:518.74");
});
