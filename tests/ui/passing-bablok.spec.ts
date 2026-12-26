import { expect, test } from "./fixtures";

test("PassingBablokPanel shows agreement on identity data and flags proportional bias", async ({ page }) => {
  await page.goto("/tests/ui/passing-bablok.html");
  await expect(page.getByTestId("pb-badge")).toHaveText("Agreement", { timeout: 25_000 });
  await expect(page.getByTestId("pb-flags")).toHaveText("None");

  await page.getByTestId("pb-y-input").fill("20, 40, 60, 80, 100, 120, 140, 160, 180, 200");
  await expect(page.getByTestId("pb-badge")).toHaveText("Bias / Non-linearity");
  await expect(page.getByTestId("pb-slope")).toContainText("2.000");
  await expect(page.getByTestId("pb-flags")).toContainText("Prop");
});
