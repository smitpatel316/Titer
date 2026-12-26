import { expect, test } from "./fixtures";

test("AiTurnCard focuses added node and reverts the turn cleanly", async ({ page }) => {
  await page.goto("/tests/ui/ai-chat-context.html");
  await expect(page.getByText("3 project changes")).toBeVisible();
  await page.getByRole("button", { name: "Focus added graph Dose Curve" }).click();
  await expect(page.locator("#focused")).toHaveText("g1");
  await page.getByRole("button", { name: "Revert AI turn" }).click();
  await expect(page.locator("#reverted")).toHaveText("true");
  await expect(page.getByText("AI turn reverted")).toBeVisible();
  await expect(page.getByRole("button", { name: "Revert AI turn" })).toBeDisabled();
});
