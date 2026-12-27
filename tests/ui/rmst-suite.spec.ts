import { expect, test } from "./fixtures";

test("RmstSuitePanel compares two survival arms, validates tau, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/rmst-suite.html");
  const diffText = await page.getByTestId("rmst-diff").textContent({ timeout: 25_000 });
  expect(diffText?.startsWith("+")).toBe(true);
  const armA24 = Number(await page.getByTestId("rmst-a").textContent());

  await page.getByTestId("rmst-tau-input").fill("12");
  const armA12 = Number(await page.getByTestId("rmst-a").textContent());
  expect(armA12).toBeLessThan(armA24);

  await page.getByTestId("rmst-tau-input").fill("100");
  await expect(page.getByTestId("rmst-error")).toBeVisible();

  await page.getByTestId("rmst-tau-input").fill("24");
  await page.getByTestId("rmst-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,SE,CI Low,CI High,Notes");
});
