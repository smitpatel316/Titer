import { expect, test } from "./fixtures";

test("ExpDecayPanel fits one-phase decay, reports half-life, and toggles zero plateau", async ({ page }) => {
  await page.goto("/tests/ui/exp-decay-quick.html");
  await expect(page.getByTestId("ed-r2")).toContainText("0.99", { timeout: 25_000 });
  await expect(page.getByTestId("ed-thalf")).toContainText("1.");

  await page.getByTestId("ed-fix-zero").check();
  await expect(page.getByTestId("ed-y0")).toContainText("/ 0.0");
});
