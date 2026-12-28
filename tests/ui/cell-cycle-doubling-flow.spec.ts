import { expect, test } from "./fixtures";

test("CellCycleDoublingFlowDialog switches tabs, validates counts, emits TableData", async ({
  page,
}) => {
  await page.goto("/tests/ui/cell-cycle-doubling-flow.html");
  await expect(page.getByTestId("cfse-output")).toContainText("DI:", { timeout: 25_000 });

  await page.getByTestId("cfse-tab-s-phase-transit").click();
  await expect(page.getByTestId("cfse-output")).toContainText("8.0 h");

  await page.getByTestId("cfse-tab-passage-schedule").click();
  await expect(page.getByTestId("cfse-output")).toContainText("Passage in:");

  await page.getByTestId("cfse-tab-cfse-index").click();
  await page.getByTestId("cfse-gens").fill("100, bad");
  await expect(page.getByTestId("cfse-error")).toBeVisible();
  await page.getByTestId("cfse-gens").fill("1000, 1200, 2400");

  await page.getByTestId("cfse-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Note");
});
