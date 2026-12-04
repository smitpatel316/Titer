// MAC-DRIVER — Mac device-route spec for e2e/specs/helpers/mac-driver.js.
//
// WHY a driver on the Mac at all: the native menu bar is real NSMenus (the app-menu
// items WORK on macOS, unlike Linux where the predefined Quit/Services
// items are disabled), and neither WebDriver nor MCP can see or click
// it. This spec proves the driver itself: it reads a real menu's items
// and clicks a real menu item, end to end, on the device.
//
// MAC-ONLY: skipped on any other platform (describe.skip). Runs under
// `node --test` on the Mac via e2e/specs/run-mac-gui.sh, which sets
// SEQ185_PROFILE (disposable HOME), SEQ185_BIN (the Titer binary) and
// SEQ185_FILE (a copy of the sample project); the spec launches its own
// app instance and kills it by PID. node:test does NOT inject
// describe/it as globals, so they are imported explicitly. It uses ONLY
// the mac-driver — no window.js/grid.js imports, so it stays runnable
// the moment the driver lands, before the rest of the conversion harness
// is in place.
//
// PIN: if the driver cannot reach the menu bar (wrong process name, AX
// denied, menu path wrong), menuItems returns [] and the first test
// fails; if the one-call menu click does not land, no new window appears
// and the second test fails. A driver that silently no-ops fails here.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { openSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import * as mac from "./helpers/mac-driver.js";

const isMac = process.platform === "darwin";

const PROFILE = process.env.SEQ185_PROFILE ?? "";
const BIN = process.env.SEQ185_BIN ?? "";
const FILE = process.env.SEQ185_FILE ?? "";

let appPid = null;

async function launchApp() {
  assert.ok(
    PROFILE && BIN && FILE,
    "seq185 specs need SEQ185_PROFILE / SEQ185_BIN / SEQ185_FILE (run via e2e/specs/run-mac-gui.sh)",
  );
  const logFd = openSync(`${PROFILE}/app.log`, "a");
  const child = spawn(BIN, [FILE], {
    env: { ...process.env, HOME: PROFILE },
    detached: true,
    stdio: ["ignore", logFd, logFd],
  });
  child.unref();
  appPid = child.pid;
  mac.setTargetPid(appPid);
  writeFileSync(`${PROFILE}/app.pid`, String(appPid), "utf8");
  const deadline = Date.now() + 60000;
  for (;;) {
    if ((await mac.listWindows()).length > 0) break;
    if (Date.now() > deadline) throw new Error("seq185: Titer showed no window 60s after launch");
    await mac.sleep(1000);
  }
  // Settle: the app's startup race drops its window intermittently (Dec 4
  // — the window appears, then leaves the AX tree while the process lives
  // on), clustering in the first seconds after launch — so the launch only
  // counts once the window has stayed up past that cluster. The check
  // polls, never a single probe: AX probes lie under load, and one empty
  // read must not condemn a live window.
  await mac.sleep(12000);
  let up = false;
  for (let i = 0; i < 3; i++) {
    if ((await mac.listWindows()).length > 0) { up = true; break; }
    await mac.sleep(1000);
  }
  if (!up) {
    throw new Error("seq185: window vanished during the launch settle (no stable window)");
  }
}

async function stopApp() {
  if (appPid === null) return;
  try {
    process.kill(appPid, "SIGTERM");
  } catch {
    // Already gone.
  }
  await mac.waitForPidGone(appPid, { timeout: 15000 });
  mac.setTargetPid(null);
  appPid = null;
}

// The standard About panel carries no title bar text, so it is counted,
// not named: poll the total window count instead of waiting on a title
// (waitForWindow("") would match the first window at once, and
// waitForWindowGone("") would wait for the whole app to close).
async function waitForWindowCount(target, { timeout = 10000, interval = 500 } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if ((await mac.countWindows("")) === target) return true;
    if (Date.now() > deadline) return false;
    await mac.sleep(interval);
  }
}

(isMac ? describe : describe.skip)("mac-driver: native menus via AppleScript", () => {
  // One launch per test (not one per suite): the app's startup race can
  // drop its window mid-run (Dec 4), and a shared launch lets a vanish
  // in test 1 fail test 2 for a reason that has nothing to do with test 2.
  beforeEach(async () => {
    // The launch settle can drop the window (the Dec 4 startup race) —
    // relaunch instead of failing the test.
    let lastErr = null;
    for (let attempt = 1; attempt <= 5; attempt++) {
      try {
        await launchApp();
        return;
      } catch (e) {
        lastErr = e;
        await stopApp();
        if (attempt === 5 || !/no window|no stable window|window vanished/.test(e.message)) throw e;
      }
    }
    throw lastErr;
  });

  afterEach(async () => {
    await stopApp();
  });

  it("lists the Help menu with the seq 432 entries", async () => {
    await mac.activateApp();
    const items = await mac.menuItems("Help");
    const titles = items.map((i) => i.title);
    for (const entry of [
      "Titer on GitHub",
      "Titer User Guide",
      "Titer Tips",
      "Buy Me a Coffee",
      "Sample Project",
    ]) {
      assert.ok(
        titles.includes(entry),
        `Help menu is missing ${JSON.stringify(entry)} (saw: ${titles.join(" | ")})`,
      );
    }
  });

  it("opens About via the Titer menu and closes it again", async () => {
    await mac.activateApp();
    // The standard About panel carries no title bar text, so it is
    // counted, not named: one more window after the click, one fewer
    // after it closes. The panel is closed via its own AX close button,
    // NOT key("Escape"): key() calls Application().activate() first, and
    // that call hides the window of a directly-spawned app on the SSH
    // device route (proven Dec 4).
    const before = await mac.listWindows();
    await mac.clickMenuItem("Titer", "About Titer");
    assert.ok(
      await waitForWindowCount(before.length + 1, { timeout: 10000 }),
      `no new window appeared after Titer > About Titer (still ${await mac.countWindows("")}, was ${before.length})`,
    );
    const during = await mac.listWindows();
    const panel = during.find((w) => !before.some((b) => b.wid === w.wid));
    assert.ok(panel, "the new window is the About panel");
    await mac.closeWindow(panel.wid);
    assert.ok(
      await waitForWindowCount(before.length, { timeout: 10000 }),
      `About panel did not close (still ${await mac.countWindows("")}, was ${before.length})`,
    );
  });
});
