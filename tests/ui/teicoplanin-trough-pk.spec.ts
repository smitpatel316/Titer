import { expect, test } from "./fixtures";
test("TeicoplaninTroughPkDialog switches tabs, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/teicoplanin-trough-pk.html");
  await expect(page.getByTestId("tei-output")).toContainText("Load=840 mg", { timeout: 25_000 });
  await page.getByTestId("tei-wt").fill("0");
  await expect(page.getByTestId("tei-error")).toBeVisible();
  await page.getByTestId("tei-wt").fill("70");
  await page.getByTestId("tei-tab-teico-trough-target").click();
  await expect(page.getByTestId("tei-output")).toContainText("Therapeutic");
  await page.getByTestId("tei-tab-teico-renal-interval").click();
  await expect(page.getByTestId("tei-output")).toContainText("q48h");
  await page.getByTestId("tei-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Teicoplanin Renal Band,Interval");
});
