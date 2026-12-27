import { expect, test } from "./fixtures";

test("RmSphericityPanel computes F, GG epsilon, and emits sphericity table", async ({ page }) => {
  await page.goto("/tests/ui/rm-sphericity.html");
  await expect(page.getByTestId("rm-f")).toBeVisible({ timeout: 25_000 });
  const fVal = Number(await page.getByTestId("rm-f").textContent());
  const ggVal = Number(await page.getByTestId("rm-gg").textContent());
  expect(fVal).toBeGreaterThan(50);
  expect(ggVal).toBeGreaterThan(0.5);
  expect(ggVal).toBeLessThanOrEqual(1);

  await page.getByTestId("rm-create-table").click();
  await expect(page.locator("#created")).toHaveText(
    "Correction,Epsilon (ε),df1,df2,F,p-value,Significant",
  );
});
