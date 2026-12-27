import { expect, test } from "./fixtures";

test("PairedProportionsPanel computes McNemar exact/mid-p and switches to Cochran's Q", async ({ page }) => {
  await page.goto("/tests/ui/paired-proportions.html");
  await expect(page.getByTestId("mc-or")).toHaveText("5.00", { timeout: 25_000 });
  await expect(page.getByTestId("mc-rd")).toContainText("15.0%");
  await expect(page.getByTestId("mc-summary")).toContainText("Significant paired shift");

  await page.getByTestId("pp-tab-cochran").click();
  await expect(page.getByTestId("cq-stat")).toContainText(/\d/);
  await expect(page.getByTestId("cq-summary")).toContainText("Q =");
});
