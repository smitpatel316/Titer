import { expect, test } from "./fixtures";

test("DoeFactorialPanel ranks effects, detects curvature, and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/doe-factorial-suite.html");
  await expect(page.getByTestId("doe-top-term")).toHaveText("A", { timeout: 25_000 });
  const curv = Number(await page.getByTestId("doe-curv").textContent());
  expect(curv).toBeCloseTo(6.0, 1);

  await page
    .getByTestId("doe-runs-input")
    .fill("A, B, Yield\n-1, -1, 12\n1, -1, 24\n-1, 1, 18\n1, 1, 26\n0, 0, 20");
  await expect(page.getByTestId("doe-curv")).toHaveText("0.00");

  await page.getByTestId("doe-runs-input").fill("");
  await expect(page.getByTestId("doe-error")).toBeVisible();

  await page
    .getByTestId("doe-runs-input")
    .fill("A, B, Yield\n-1, -1, 12\n1, -1, 24\n-1, 1, 18\n1, 1, 26\n0, 0, 20");
  await page.getByTestId("doe-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Term,Effect,Coef,SE,p-value,Significant");
});
