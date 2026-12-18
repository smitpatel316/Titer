// Seq 782 remainder (plane4 lane B): DOM-level proof that the web
// Undo/Redo key routing installed in the REAL AppShell (app-shell.tsx,
// "#138" leg) drives the project store in the browser build — rename a
// sheet through the sidebar's own editor (public UI path), undo with
// Control+Z outside any text field, redo with Control+Shift+Z.
import { expect, test } from "./fixtures";

test("782: Control+Z undoes a sidebar rename in the real app shell; Control+Shift+Z redoes it", async ({
  page,
}) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/undo-routing4.html", { waitUntil: "commit" });

  // The default blank project's table, in the navigator.
  const item = page.getByText("Table 1", { exact: true }).first();
  await expect(item).toBeVisible({ timeout: 180000 });

  // Public rename path: double-click opens the inline editor.
  await item.dblclick();
  const editor = page.locator("input[value='Table 1']");
  await expect(editor).toBeVisible({ timeout: 30000 });
  await editor.fill("Renamed782");
  // Enter commits and unmounts the editor (blur -> onDone); pressing via
  // the locator retries on the detached element under load, so send the
  // key to the focused field through the keyboard instead.
  await page.keyboard.press("Enter");
  await expect(page.getByText("Renamed782", { exact: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Table 1", { exact: true })).toHaveCount(0, { timeout: 30000 });

  // Focus is back on the navigator list (not a text field): the app
  // shell's handler routes Control+Z to the project store.
  await page.keyboard.press("Control+z");
  await expect(page.getByText("Table 1", { exact: true }).first()).toBeVisible({ timeout: 30000 });
  await expect(page.getByText("Renamed782", { exact: true })).toHaveCount(0);

  await page.keyboard.press("Control+Shift+Z");
  await expect(page.getByText("Renamed782", { exact: true }).first()).toBeVisible({ timeout: 30000 });
});
