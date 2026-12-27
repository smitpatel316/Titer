import { expect, test } from "./fixtures";

test("LandmarkHazardPanel updates conditional survival live and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/landmark-hazard-suite.html");
  const cond1 = Number(((await page.getByTestId("lh-cond").textContent({ timeout: 25_000 })) ?? "").replace("%", ""));
  expect(cond1).toBeGreaterThan(0);
  expect(cond1).toBeLessThan(100);

  await page.getByTestId("lh-t1-input").fill("10");
  const cond2 = Number(((await page.getByTestId("lh-cond").textContent()) ?? "").replace("%", ""));
  expect(cond2).toBeGreaterThanOrEqual(cond1);

  await page.getByTestId("lh-t1-input").fill("20");
  await expect(page.getByTestId("lh-error")).toBeVisible();

  await page.getByTestId("lh-t1-input").fill("6");
  await page.getByTestId("lh-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
