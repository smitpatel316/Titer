import { expect, test } from "./fixtures";

test("BayesAbBetaPanel computes posterior superiority, reacts live, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/bayes-ab-beta-suite.html");
  const probText = await page.getByTestId("bab-prob").textContent({ timeout: 25_000 });
  expect(Number((probText ?? "").replace("%", ""))).toBeGreaterThan(99);

  await page.getByTestId("bab-kb-input").fill("10");
  await expect(page.getByTestId("bab-prob")).toHaveText("50.0%");

  await page.getByTestId("bab-ka-input").fill("");
  await expect(page.getByTestId("bab-error")).toBeVisible();

  await page.getByTestId("bab-ka-input").fill("10");
  await page.getByTestId("bab-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
