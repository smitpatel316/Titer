import { expect, test } from "./fixtures";

test("PoissonChangepointPanel detects Poisson/Normal changepoints, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/poisson-changepoint-pelt.html");
  await expect(page.getByTestId("cp-points")).toHaveText("7, 13", { timeout: 25_000 });

  await page.getByTestId("cp-series-input").fill("1, 2, -3, 4, 5, 6, 7, 8");
  await expect(page.getByTestId("cp-error")).toBeVisible();

  await page.getByTestId("cp-model").selectOption("normal");
  await expect(page.getByTestId("cp-error")).toBeHidden();
  await page.getByTestId("cp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Segment,Range (1-based),Length,Mean (µ)");
});
