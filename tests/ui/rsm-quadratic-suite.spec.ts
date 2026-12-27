import { expect, test } from "./fixtures";

const SADDLE_CSV = [
  "X1, X2, Y",
  "-1, -1, 50",
  "1, -1, 50",
  "-1, 1, 50",
  "1, 1, 50",
  "-1, 0, 54",
  "1, 0, 54",
  "0, -1, 46",
  "0, 1, 46",
  "0, 0, 50",
].join("\n");

test("RsmQuadraticPanel optimizes CCD maximum, detects saddle, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/rsm-quadratic-suite.html");
  await expect(page.getByTestId("rsm-type")).toHaveText("Maximum", { timeout: 25_000 });
  await expect(page.getByTestId("rsm-opt-x1")).toHaveText("0.50");
  await expect(page.getByTestId("rsm-opt-x2")).toHaveText("-0.50");
  const yStar = Number(await page.getByTestId("rsm-opt-y").textContent());
  expect(yStar).toBeCloseTo(100.0, 1);

  await page.getByTestId("rsm-data-input").fill(SADDLE_CSV);
  await expect(page.getByTestId("rsm-type")).toHaveText("Saddle");

  await page.getByTestId("rsm-data-input").fill("");
  await expect(page.getByTestId("rsm-error")).toBeVisible();

  await page.getByTestId("rsm-data-input").fill(SADDLE_CSV);
  await page.getByTestId("rsm-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Term,Estimate,SE,t-stat,p-value,Significant");
});
