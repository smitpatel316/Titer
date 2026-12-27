import { expect, test } from "./fixtures";

test("DemingMethodPanel updates slope with lambda, flags bias, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/deming-method-suite.html");
  const s1 = Number(await page.getByTestId("deming-slope").textContent({ timeout: 25_000 }));
  expect(s1).toBeGreaterThan(0.95);
  expect(s1).toBeLessThan(1.05);

  await page.getByTestId("deming-lambda-input").fill("1000");
  const sHigh = Number(await page.getByTestId("deming-slope").textContent());
  expect(sHigh).not.toBe(s1);

  await page
    .getByTestId("deming-data-input")
    .fill("10, 17.8\n20, 29.7\n30, 42.8\n40, 54.7\n50, 67.8\n60, 79.7\n70, 92.8\n80, 104.7");
  await expect(page.getByTestId("deming-prop-bias")).toHaveText("Detected");
  await expect(page.getByTestId("deming-const-bias")).toHaveText("Detected");

  await page.getByTestId("deming-insert-btn").click();
  await expect(page.locator("#created")).toHaveText(
    "Parameter,Estimate,Jackknife SE,CI Low,CI High,Verdict",
  );
});
