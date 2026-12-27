import { expect, test } from "./fixtures";

test("CochranBowkerPanel edits both tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cochran-bowker-suite.html");
  const pDefault = Number(await page.getByTestId("cb-p").textContent({ timeout: 25_000 }));
  expect(pDefault).toBeLessThan(0.05);

  await page.getByTestId("cb-cochran-input").fill("1, 1, 1\n0, 0, 0\n1, 1, 1");
  await expect(page.getByTestId("cb-stat")).toHaveText("0.000");
  await expect(page.getByTestId("cb-p")).toHaveText("1.0000");

  await page.getByTestId("cb-tab-bowker").click();
  const pBowker = Number(await page.getByTestId("cb-p").textContent());
  expect(pBowker).toBeLessThan(0.01);

  await page.getByTestId("cb-bowker-input").fill("10, 5, 2\n5, 10, 4\n2, 4, 10");
  await expect(page.getByTestId("cb-stat")).toHaveText("0.000");
  await expect(page.getByTestId("cb-p")).toHaveText("1.0000");

  await page.getByTestId("cb-bowker-input").fill("");
  await expect(page.getByTestId("cb-error")).toBeVisible();

  await page.getByTestId("cb-bowker-input").fill("10, 5, 2\n5, 10, 4\n2, 4, 10");
  await page.getByTestId("cb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
