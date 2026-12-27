import { expect, test } from "./fixtures";

test("CdEllipticityDialog computes MRE, % alpha-helix, 222/208 ratio, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cd-ellipticity-calc.html");
  await expect(page.getByTestId("cd-mre")).toHaveText("-24200", { timeout: 25_000 });

  await page.getByTestId("cd-conc").fill("0");
  await expect(page.getByTestId("cd-error")).toBeVisible();
  await page.getByTestId("cd-conc").fill("0.1");

  await page.getByTestId("cd-tab-helix").click();
  await expect(page.getByTestId("cd-helix-pct")).toHaveText("50.0%");

  await page.getByTestId("cd-tab-ratio").click();
  await expect(page.getByTestId("cd-ratio")).toHaveText("1.050");
  await expect(page.getByTestId("cd-ht-status")).toHaveText("Optimal (<600 V)");
  await page.getByTestId("cd-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Notes");
});
