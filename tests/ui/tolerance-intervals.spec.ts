import { expect, test } from "./fixtures";

test("ToleranceIntervalsPanel computes ISO k-factor, Wilks n_min, and emits table", async ({ page }) => {
  await page.goto("/tests/ui/tolerance-intervals.html");
  await expect(page.getByTestId("ti-nmin")).toHaveText("93", { timeout: 25_000 });
  const k = Number(await page.getByTestId("ti-k").textContent());
  expect(Math.abs(k - 3.379)).toBeLessThan(0.01);

  await page.getByTestId("ti-sided").selectOption("upper");
  await expect(page.getByTestId("ti-nmin")).toHaveText("59");

  await page.getByTestId("ti-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Method,Lower Bound,Upper Bound,Factor / n_min,Status",
  );
});
