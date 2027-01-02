import { expect, test } from "./fixtures";

test("TuckerCongruencePhiPanel computes phi, validates, and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/tucker-congruence-phi.html");
  await expect(page.getByTestId("tucker-output")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("tucker-output")).toContainText("Equal factors");
  await page.getByTestId("tucker-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Factor loading pairs").fill("0, 0\n0, 0");
  await expect(page.getByTestId("tucker-error")).toBeVisible();
});
