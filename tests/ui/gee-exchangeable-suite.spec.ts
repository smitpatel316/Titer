import { expect, test } from "./fixtures";

test("GeeExchangeablePanel estimates slope/ICC/robust SE, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/gee-exchangeable-suite.html");
  const slope = Number((await page.getByTestId("gee-slope").textContent({ timeout: 25_000 })) ?? "0");
  expect(slope).toBeCloseTo(2.0, 1);

  await page.getByTestId("gee-data-input").fill("C1, 0, 1\nC2, 1, 2");
  await expect(page.getByTestId("gee-error")).toBeVisible();

  await page
    .getByTestId("gee-data-input")
    .fill("C1,0,12\nC1,1,14\nC1,2,16\nC2,0,8\nC2,1,10\nC2,2,12\nC3,0,10\nC3,1,12\nC3,2,14\nC4,0,14\nC4,1,16\nC4,2,18");
  await page.getByTestId("gee-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
