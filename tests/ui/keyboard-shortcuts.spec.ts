import { expect, test } from "./fixtures";

test("KeyboardShortcutsDialog renders categories, filters live, shows empty state, and closes on Escape", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 760 });
  await page.goto("/tests/ui/keyboard-shortcuts.html");

  await expect(page.getByRole("heading", { name: "Keyboard Shortcuts" })).toBeVisible();
  await expect(page.getByRole("region", { name: "File & Tabs" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Navigation & Search" })).toBeVisible();

  const filter = page.getByLabel("Filter shortcuts");
  await filter.fill("Find");
  await expect(page.getByText("Find…")).toBeVisible();
  await expect(page.getByText("⌘F")).toBeVisible();
  await expect(page.getByRole("region", { name: "File & Tabs" })).toHaveCount(0);

  await filter.fill("zzz-no-match");
  await expect(page.getByTestId("shortcuts-empty")).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.getByTestId("dialog-state")).toHaveText("closed");
});
