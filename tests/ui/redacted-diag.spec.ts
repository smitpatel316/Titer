import { expect, test } from "./fixtures";

test("redacted diagnostic bundle scrubs all sensitive tokens in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/redacted-diag.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    clean: boolean;
    leaks: string[];
    rowCount: number;
  };
  expect(data.clean).toBe(true);
  expect(data.leaks).toEqual([]);
  expect(data.rowCount).toBe(1);
});
