import { expect, test } from "./fixtures";

test("ClsiEp05PrecisionPanel computes repeatability & within-lab SD, validates input, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/clsi-ep05-precision.html");
  const swl = Number((await page.getByTestId("ep05-swl").textContent({ timeout: 25_000 })) ?? "0");
  const sr = Number((await page.getByTestId("ep05-sr").textContent()) ?? "0");
  expect(swl).toBeGreaterThanOrEqual(sr);

  await page.getByTestId("ep05-data-input").fill("D1, 10\nD1, 11\nD2, 10\nD2, 11");
  await expect(page.getByTestId("ep05-error")).toBeVisible();

  await page.getByTestId("ep05-data-input").fill("D1, 10\nD1, 11\nD2, 12\nD2, 13\nD3, 11\nD3, 12");
  await page.getByTestId("ep05-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Component,SD,%CV,95% CI (SD)");
});
