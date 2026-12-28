import { expect, test } from "./fixtures";
test("GamesHowellPosthocPanel computes pairs & CLD, validates groups, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/games-howell-posthoc.html");
  await expect(page.getByTestId("gh-output")).toContainText("3 pairs", { timeout: 25_000 });
  await page.getByTestId("gh-input").fill("NaN: 1,2\nB: 3,4\nC: 5,6");
  await expect(page.getByTestId("gh-error")).toBeVisible();
  await page.getByTestId("gh-input").fill("Ctrl: 10, 12, 11\nLow: 11, 14, 15\nHigh: 22, 28, 25");
  await page.getByTestId("gh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Comparison,Diff (95% CI),df / q,p-value,Sig");
});