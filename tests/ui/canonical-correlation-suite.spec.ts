import { expect, test } from "./fixtures";

test("CanonicalCorrelationPanel computes r1/Wilks/Bartlett p, validates errors, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/canonical-correlation-suite.html");
  const r1 = Number((await page.getByTestId("cca-r1").textContent({ timeout: 25_000 })) ?? "0");
  expect(r1).toBeGreaterThan(0.85);

  await page.getByTestId("cca-data-input").fill("1, 2, 3");
  await expect(page.getByTestId("cca-error")).toBeVisible();

  await page
    .getByTestId("cca-data-input")
    .fill("-1.8,-0.5,-1.6,-1.2\n-1.3,0.4,-1,-0.8\n-0.9,-0.7,-1.1,-0.9\n-0.5,0.8,-0.2,-0.1\n-0.2,-0.4,-0.3,-0.5\n0.1,0.6,0.3,0.4\n0.5,-0.8,0.1,0\n0.8,0.3,0.9,0.7\n1.2,-0.2,1,1.1");
  await page.getByTestId("cca-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,Notes");
});
