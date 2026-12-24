import { expect, test } from "./fixtures";

// Seq 968 + 969 (Helix 1.1.8 clean-room), rendered (mocked-bridge
// headless Chromium; no native or hosted-desktop claim):
//  969: space/apostrophe-grouped and typographic-minus cells raise
//       the grouped-numbers banner; one click converts them and a
//       date-shaped cell is left alone.
//  968: save -> edit -> undo reads clean again; redo re-dirties.
test("alternate-spelling numbers offer a one-click convert", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/seq968-969.html");

  const banner = page.getByTestId("thousands-banner");
  await expect(banner).toBeVisible({ timeout: 30000 });
  await expect(banner).toContainText("3 cells");
  await expect(banner).toContainText("1 234 567");
  await expect(banner).toContainText("1234567");

  await banner.getByRole("button", { name: "Remove separators" }).click();

  await expect(banner).toHaveCount(0);
  await expect(page.getByText("1234567", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1234.5", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("-5.5", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("2024 01 15", { exact: true }).first()).toBeVisible();
});

test("undoing back to the saved state clears the unsaved mark", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await page.goto("/tests/ui/seq968-969.html");

  const dirty = page.getByTestId("dirty-state");
  await expect(dirty).toHaveText("clean", { timeout: 30000 });

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dirty).toHaveText("dirty");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dirty).toHaveText("clean");

  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(dirty).toHaveText("dirty");

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dirty).toHaveText("clean");

  // Saving re-baselines: edit past the save, undo back to it.
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(dirty).toHaveText("dirty");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dirty).toHaveText("clean");
  await page.getByRole("button", { name: "Edit2", exact: true }).click();
  await expect(dirty).toHaveText("dirty");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(dirty).toHaveText("clean");
});
