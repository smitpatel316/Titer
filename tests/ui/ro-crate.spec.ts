import { expect, test } from "./fixtures";

test("RO-Crate 1.1 archive builds and verifies SHA-256 checksums in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/ro-crate.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    contextMatches: boolean;
    byteLength: number;
    inspected: { valid: boolean; missingFiles: string[]; mismatchedFiles: unknown[] };
  };
  expect(data.contextMatches).toBe(true);
  expect(data.byteLength).toBeGreaterThan(100);
  expect(data.inspected.valid).toBe(true);
  expect(data.inspected.missingFiles).toEqual([]);
  expect(data.inspected.mismatchedFiles).toEqual([]);
});
