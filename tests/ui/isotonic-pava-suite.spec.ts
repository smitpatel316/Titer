import { expect, test } from "./fixtures";

test("IsotonicPavaPanel fits monotone curve, switches direction, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/isotonic-pava-suite.html");
  const r2Inc = Number(await page.getByTestId("iso-r2").textContent({ timeout: 25_000 }));
  expect(r2Inc).toBeGreaterThan(0.95);

  await page.getByTestId("iso-dir-select").selectOption("decreasing");
  const r2Dec = Number(await page.getByTestId("iso-r2").textContent());
  expect(r2Dec).toBeLessThan(0.1);

  await page.getByTestId("iso-data-input").fill("");
  await expect(page.getByTestId("iso-error")).toBeVisible();

  await page.getByTestId("iso-data-input").fill("1, 1\n2, 4\n3, 2\n4, 5");
  await page.getByTestId("iso-dir-select").selectOption("increasing");
  await expect(page.getByTestId("iso-blocks")).toHaveText("3");
  await page.getByTestId("iso-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("X,Observed Y,Isotonic Fit");
});
