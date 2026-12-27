import { expect, test } from "./fixtures";

test("BrunnerMunzelPanel computes relative effect, reacts live, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/brunner-munzel-suite.html");
  const pHat = Number(await page.getByTestId("bm-phat").textContent({ timeout: 25_000 }));
  expect(pHat).toBeGreaterThan(0.9);

  await page.getByTestId("bm-x-input").fill("3, 5, 4, 6, 4, 7, 5");
  await expect(page.getByTestId("bm-phat")).toHaveText("0.5000");

  await page.getByTestId("bm-x-input").fill("");
  await expect(page.getByTestId("bm-error")).toBeVisible();

  await page.getByTestId("bm-x-input").fill("1, 2, 1, 2, 3, 2, 1");
  await page.getByTestId("bm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
