import { expect, test } from "./fixtures";

test("CohenF2LocalRegPanel computes local f^2 and F, validates, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/cohen-f2-local-reg.html");
  await expect(page.getByTestId("cohen-f2-local-reg-panel")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("cf2-output")).toContainText("f^2=");
  await page.getByTestId("cf2-insert-btn").click();
  await expect(page.getByTestId("table-cols")).toHaveText("3");
  await page.getByLabel("Hierarchical regression parameters").fill("0.5 0.3 2 1 50");
  await expect(page.getByTestId("cf2-error")).toBeVisible();
});
