import { expect, test } from "./fixtures";

test("refreshLinkedWorkbookSheets updates only changed sheet in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/linked-sheet-refresh.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    updatedCount: number;
    unchangedCount: number;
    preservedT1: boolean;
  };
  expect(data).toEqual({ updatedCount: 1, unchangedCount: 1, preservedT1: true });
});
