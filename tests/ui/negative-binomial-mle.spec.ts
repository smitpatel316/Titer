import { expect, test } from "./fixtures";

test("NegativeBinomialPanel detects overdispersion, validates counts, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/negative-binomial-mle.html");
  const ratio = Number(((await page.getByTestId("nb-ratio").textContent({ timeout: 25_000 })) ?? "").replace("×", ""));
  expect(ratio).toBeGreaterThan(3);

  await page.getByTestId("nb-data-input").fill("0, -1, 2");
  await expect(page.getByTestId("nb-error")).toBeVisible();

  await page.getByTestId("nb-data-input").fill("0,0,1,2,18,25,4,0,2,12,31,1");
  await page.getByTestId("nb-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
