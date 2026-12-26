import { expect, test } from "./fixtures";

test("domain sample project serializes and parses cleanly in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/domain-samples.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as { ok: boolean; tables: number };
  expect(data.ok).toBe(true);
  expect(data.tables).toBe(1);
});
