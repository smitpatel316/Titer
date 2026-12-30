import { expect, test } from "./fixtures";
test("FlowCompBeadsFmoDialog switches tabs, validates samples, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/flow-comp-beads-fmo.html");
  await expect(page.getByTestId("fmo-output")).toContainText("Ab=", { timeout: 25_000 });
  await page.getByTestId("fmo-samples").fill("0");
  await expect(page.getByTestId("fmo-error")).toBeVisible();
  await page.getByTestId("fmo-tab-fmo-tube-matrix").click();
  await expect(page.getByTestId("fmo-output")).toContainText("Tubes=18");
  await page.getByTestId("fmo-tab-bead-events-acquisition").click();
  await expect(page.getByTestId("fmo-output")).toContainText("Events=20000");
  await page.getByTestId("fmo-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Comp-Bead Acquisition,Value");
});
