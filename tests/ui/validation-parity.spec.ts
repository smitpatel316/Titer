import { expect, test } from "./fixtures";

test("ValidationParityTable filters by Prism 11.2 and searches nested", async ({ page }) => {
  await page.goto("/tests/ui/validation-parity.html");
  await page.getByRole("button", { name: "Prism 11.2" }).click();
  await page.getByPlaceholder("Search analysis…").fill("nested");
  await expect(page.getByText("Nested t test (REML)")).toBeVisible();
  await expect(page.getByText("Nested one-way ANOVA (REML)")).toBeVisible();
  await expect(page.getByText("2 entries · 2 exact")).toBeVisible();
});
