import { expect, test } from "./fixtures";

test("NetReclassificationPanel computes NRI/IDI, reacts to cutoff, and emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/net-reclassification-idi.html");
  await expect(page.getByTestId("nri-cont")).toHaveText("2.000", { timeout: 25_000 });
  const idi = Number(await page.getByTestId("nri-idi").textContent());
  expect(idi).toBeGreaterThan(0.3);

  await page.getByTestId("nri-cutoff-input").fill("");
  await expect(page.getByTestId("nri-error")).toBeVisible();

  await page.getByTestId("nri-cutoff-input").fill("0.20");
  await page.getByTestId("nri-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Estimate,SE,z-stat,p-value");
});
