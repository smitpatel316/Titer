// Headless migration batch 1: updater prompt paths. Windows is the
// biggest user base and its update path is manual-download wording
// (no in-place install) — pinned here on the mocked bridge for both
// platforms; the real in-place swap stays a Mac checklist leg.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test("macOS installable update prompt offers Update Now and maps Later", async ({ page }) => {
  await openHeadlessApp(page, "macos");
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Later", "askToUpdate");
    const accepted = await app.native.askToUpdate("2.7.0", false, true);
    return { accepted, shown: app.mock.shownDialogs };
  });
  expect(result.accepted).toBe(false);
  expect(result.shown[0].label).toBe("askToUpdate");
  expect(result.shown[0].title).toContain("2.7.0");
});

test("Windows manual update prompt names the .exe and SmartScreen", async ({ page }) => {
  await openHeadlessApp(page, "windows");
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Download from GitHub", "askToUpdate");
    const accepted = await app.native.askToUpdate("2.7.0", false, false);
    return { accepted, shown: app.mock.shownDialogs };
  });
  expect(result.accepted).toBe(true);
  expect(String(result.shown[0].message)).toContain(".exe");
  expect(String(result.shown[0].message)).toContain("SmartScreen");
});
