import { expect, test } from "./fixtures";

test("BioassayPotencyPanel computes USP relative potency, flags non-parallelism, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/bioassay-potency.html");
  await expect(page.getByTestId("bp-valid")).toHaveText("Valid", { timeout: 25_000 });
  const rpText = await page.getByTestId("bp-potency").textContent();
  const rp = Number(rpText?.replace("%", ""));
  expect(rp).toBeGreaterThan(140);
  expect(rp).toBeLessThan(160);

  await page
    .getByTestId("bp-test-input")
    .fill("1, 10\n1, 11\n3, 15\n3, 16\n10, 20\n10, 21\n30, 25\n30, 26");
  await expect(page.getByTestId("bp-valid")).toHaveText("Invalid (Non-parallel)");

  await page.getByTestId("bp-test-input").fill("");
  await expect(page.getByTestId("bp-error")).toBeVisible();

  await page
    .getByTestId("bp-test-input")
    .fill("1, 26.8\n1, 27.4\n3, 45.6\n3, 46.7\n10, 66.5\n10, 67.6\n30, 85.4\n30, 86.7");
  await page.getByTestId("bp-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,CI / df,Notes");
});
