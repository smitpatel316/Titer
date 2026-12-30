import { expect, test } from "./fixtures";
test("HenzeZirklerNormalityPanel computes HZ/p, validates rows, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/henze-zirkler-normality.html");
  await expect(page.getByTestId("hz-output")).toContainText("HZ=", { timeout: 25_000 });
  await page.getByTestId("hz-input").fill("bad row");
  await expect(page.getByTestId("hz-error")).toBeVisible();
  await page.getByTestId("hz-input").fill("1.2 2.1\n1.5 2.4\n1.8 2.9\n2.1 3.0\n2.4 3.5\n1.9 2.7\n2.6 3.8\n1.4 2.0");
  await expect(page.getByTestId("hz-output")).toContainText("p=");
  await page.getByTestId("hz-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Henze-Zirkler Metric,Value,Notes");
});
