import { expect, test } from "./fixtures";

test("headless workflow runner executes cleanly in browser runtime", async ({ page }) => {
  await page.goto("/tests/ui/headless-runner.html");
  await expect(page.locator("#result")).not.toHaveText("pending");
  const data = JSON.parse((await page.locator("#result").textContent())!) as {
    ok: boolean;
    tables: number;
    heading: string;
  };
  expect(data.ok).toBe(true);
  expect(data.tables).toBe(2);
  expect(data.heading).toBe("# Browser Batch");
});
