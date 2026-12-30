import { expect, test } from "./fixtures";
test("BrierSkillScorePanel computes BS/BSS, validates input, emits TableData", async ({ page }) => {
  await page.goto("/tests/ui/brier-skill-score.html");
  await expect(page.getByTestId("bss-output")).toContainText("BS=0.0467", { timeout: 25_000 });
  await page.getByTestId("bss-input").fill("0.9 1");
  await expect(page.getByTestId("bss-error")).toBeVisible();
  await page.getByTestId("bss-input").fill("0.9 1\n0.8 1\n0.7 1\n0.2 0\n0.1 0\n0.3 0");
  await expect(page.getByTestId("bss-output")).toContainText("BSS=0.813");
  await page.getByTestId("bss-insert-btn").click();
  await expect(page.locator("#created")).toHaveText("Brier Skill Metric,Value,Interpretation");
});
