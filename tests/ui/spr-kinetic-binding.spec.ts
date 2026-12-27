import { expect, test } from "./fixtures";

test("SprKineticBindingDialog edits all 3 tabs live and emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/spr-kinetic-binding.html");
  await expect(page.getByTestId("spr-kd")).toHaveText("1.00 nM", { timeout: 25_000 });
  await expect(page.getByTestId("spr-thalf")).toHaveText("11.55 min");

  await page.getByTestId("spr-tab-assoc").click();
  await expect(page.getByTestId("spr-feq")).toHaveText("90.91%");

  await page.getByTestId("spr-tab-rmax").click();
  await expect(page.getByTestId("spr-rmax")).toHaveText("50.00 RU");

  await page.getByTestId("spr-rl-input").fill("300");
  await expect(page.getByTestId("spr-rmax")).toHaveText("100.00 RU");

  await page.getByTestId("spr-rl-input").fill("");
  await expect(page.getByTestId("spr-error")).toBeVisible();

  await page.getByTestId("spr-rl-input").fill("150");
  await page.getByTestId("spr-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Metric,Value,Units / Notes");
});
