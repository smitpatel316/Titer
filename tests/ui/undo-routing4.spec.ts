// Seq 782 remainder (plane4 lane B): DOM-level proof that the web
// Undo/Redo key routing installed in the REAL AppShell (app-shell.tsx,
// "#138" leg) drives the project store in the browser build — rename a
// sheet through the sidebar's own editor (public UI path), undo with
// Control+Z outside any text field, redo with Control+Shift+Z.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

test("782: Control+Z undoes a sidebar rename in the real app shell; Control+Shift+Z redoes it", async ({
  page,
}) => {
  test.setTimeout(300000);
  // What's New + Welcome auto-show on a fresh profile and their modals
  // intercept the sidebar dblclick — seed both off.
  const packageVersion: string = JSON.parse(readFileSync("package.json", "utf8")).version;
  await page.addInitScript((version) => {
    localStorage.setItem("titer.whats-new-seen", version);
    localStorage.setItem("titer.show-welcome", "false");
  }, packageVersion);
  await page.goto("/tests/ui/undo-routing4.html", { waitUntil: "commit" });

  // The default blank project's table, in the navigator.
  const item = page.getByText("Table 1", { exact: true }).first();
  await expect(item).toBeVisible({ timeout: 180000 });

  // Public rename path: double-click opens the inline editor. Under
  // load a dblclick can land as two singles; retry until the editor
  // is the observable state.
  const editor = page.locator("input[value='Table 1']");
  for (let attempt = 0; attempt < 5; attempt++) {
    await item.dblclick();
    try {
      await expect(editor).toBeVisible({ timeout: 5000 });
      break;
    } catch {
      if (attempt === 4) throw new Error("sidebar rename editor never opened after 5 double-clicks");
    }
  }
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
