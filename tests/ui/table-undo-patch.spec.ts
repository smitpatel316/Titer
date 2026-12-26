import { expect, test } from "./fixtures";

test("structural-sharing edit, undo, and redo preserve untouched rows in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/table-undo-patch.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    sharedRow1: boolean;
    afterVal: string;
    undoneVal: string;
    redoneVal: string;
  };
  expect(data).toEqual({
    sharedRow1: true,
    afterVal: "123",
    undoneVal: "10",
    redoneVal: "123",
  });
});
