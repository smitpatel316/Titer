import { expect, test } from "./fixtures";

test("SUPPORT.md exposes migration guide, redacted diagnostics, and Discussions links", async ({ page }) => {
  await page.goto("/tests/ui/community-templates.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    hasMigration: boolean;
    hasRedacted: boolean;
    hasDiscussions: boolean;
  };
  expect(data.hasMigration).toBe(true);
  expect(data.hasRedacted).toBe(true);
  expect(data.hasDiscussions).toBe(true);
});
