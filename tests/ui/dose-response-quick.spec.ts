import { expect, test } from "./fixtures";

test("DoseResponseQuickPanel fits 4PL inhibition curve and reports IC50 and Hill slope", async ({ page }) => {
  await page.goto("/tests/ui/dose-response-quick.html");
  await expect(page.getByTestId("dr-badge")).toHaveText("Inhibition (IC50)", { timeout: 25_000 });
  await expect(page.getByTestId("dr-ec50")).toContainText(/\d/);
  await expect(page.getByTestId("dr-hill")).toContainText("-");
  await expect(page.getByTestId("dr-r2")).toContainText("0.99");
});
