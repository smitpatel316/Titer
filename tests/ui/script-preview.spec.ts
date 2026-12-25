import { expect, test } from "./fixtures";

test("script dry-run preview works cleanly in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/script-preview.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    liveUnchanged: boolean;
    validOk: boolean;
    createdCount: number;
    invalidOk: boolean;
    invalidLine: number;
  };
  expect(data.liveUnchanged).toBe(true);
  expect(data.validOk).toBe(true);
  expect(data.createdCount).toBe(1);
  expect(data.invalidOk).toBe(false);
  expect(data.invalidLine).toBe(2);
});
