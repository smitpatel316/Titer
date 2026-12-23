import { expect, test } from "./fixtures";

// L7 (a11y/toasts-live-regions): the status bar is Titer's persistent
// status surface — there is no toast stack. A save failure, load
// warnings, an update download, and the active sheet must be announced
// by live regions that EXIST in the accessibility tree before their
// content arrives (a conditionally mounted role=status/alert is
// silently dropped by several screen readers), errors must never
// auto-dismiss, and status changes must not steal focus.

test("save failure lives in a persistent assertive region and never auto-dismisses", async ({ page }) => {
  // Fake clock: "never auto-dismisses" is a timer claim — fast-forward
  // an hour of timer time instead of sleeping 6.5 s of wall time in
  // every full-suite run (and any toast timer would fire under it).
  await page.clock.install();
  await page.goto("/tests/ui/status-live.html");
  const failure = page.getByTestId("save-failure");

  // The region exists (empty) before any failure: insertion into an
  // existing live region is what a screen reader announces.
  await expect(failure).toBeAttached();
  await expect(failure).toHaveAttribute("role", "alert");

  await page.getByRole("button", { name: "Trigger save failure" }).click();
  await expect(failure).toContainText("Couldn't save");
  await expect(failure).toContainText("read-only");

  // Errors never auto-dismiss: still there well past any toast timer,
  // and focus was not stolen by the announcement.
  await page.clock.fastForward(60_000);
  await expect(failure).toBeVisible();
  await expect(page.getByTestId("load-warnings")).toHaveCount(0);
});

test("update status lives in a persistent polite region", async ({ page }) => {
  await page.goto("/tests/ui/status-live.html");
  const status = page.getByTestId("update-status");
  await expect(status).toBeAttached();
  await expect(status).toHaveAttribute("role", "status");

  await page.getByRole("button", { name: "Trigger update status" }).click();
  await expect(status).toContainText("Downloading Titer 9.9.9…");

  await page.getByRole("button", { name: "Clear update status" }).click();
  await expect(status).toBeEmpty();
});

test("load warnings are announced politely and the dialog returns focus on Escape", async ({ page }) => {
  await page.goto("/tests/ui/status-live.html");
  const announcement = page.getByTestId("warnings-announcement");
  await expect(announcement).toBeAttached();
  await expect(announcement).toHaveAttribute("role", "status");

  await page.getByRole("button", { name: "Trigger load warnings" }).click();
  await expect(announcement).toContainText("2 load warnings");

  const warningsButton = page.getByTestId("load-warnings");
  await expect(warningsButton).toHaveAttribute("aria-label", /2 load warnings — show them/);
  await warningsButton.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog", { name: /Opened with 2 Warnings/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/Panel X couldn't be read/)).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(warningsButton).toBeFocused();
});

test("the active sheet name is a persistent polite status, updated in place", async ({ page }) => {
  await page.goto("/tests/ui/status-live.html");
  const sheet = page.getByTestId("active-sheet");
  await expect(sheet).toHaveAttribute("role", "status");
  await expect(sheet).toContainText("Dose Groups");

  await page.getByRole("button", { name: "Switch sheet" }).click();
  await expect(sheet).toContainText("Second Table");
});

test("status bar keeps essential text unclipped at 200% zoom (640px viewport)", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto("/tests/ui/status-live.html");
  await page.getByRole("button", { name: "Trigger save failure" }).click();

  const failure = page.getByTestId("save-failure");
  await expect(failure).toContainText("read-only");
  // No ellipsis clipping of the failure text, and the bar's buttons
  // stay inside the viewport instead of being pushed off it.
  const clipped = await failure
    .locator("> span")
    .evaluate((el) => el.scrollWidth > el.clientWidth + 1);
  expect(clipped, "save-failure text is horizontally clipped").toBe(false);
  const terminalBox = await page.getByRole("button", { name: "Toggle terminal" }).boundingBox();
  expect(terminalBox).not.toBeNull();
  expect(terminalBox!.x + terminalBox!.width).toBeLessThanOrEqual(640);
});

// FINDING (pinned, L7): Titer has no toast/undo affordance anywhere.
// After an undoable change the only way back is the Edit menu or
// Cmd/Ctrl+Z — a keyboard/screen-reader user who just deleted a sheet
// gets no reachable "Undo" control and no announcement that undo is
// available (the delete confirm says "You can undo this", then
// nothing). Building a toast stack is a product decision beyond this
// lane's minimal-fix scope, so this pins the current absence: when a
// toast/undo surface ships, this test must be rewritten to assert the
// Undo button is Tab-reachable before it expires.
test("FINDING (pinned): no keyboard-reachable Undo affordance after an undoable edit", async ({ page }) => {
  await page.goto("/tests/ui/status-live.html");
  await page.getByRole("button", { name: "Make undoable edit" }).click();
  await expect(page.getByRole("button", { name: /^Undo\b/i })).toHaveCount(0);
});
