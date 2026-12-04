// MAC-QUIT-DIALOGS — seq 185 device-route spec: quitting with unsaved
// work shows the native save prompt, and the answer decides whether the
// app quits.
//
// MAC-ONLY: skipped on any other platform (describe.skip). Runs under
// `node --test` on the Mac via e2e/specs/run-mac-gui.sh, which sets
// SEQ185_PROFILE (disposable HOME), SEQ185_BIN (the Titer binary) and
// SEQ185_FILE (a copy of the sample project). Each test launches its own
// app instance and kills it by PID — never by name, so Smit's session is
// never touched. The runner refuses to start while any Titer is running.
//
// WHAT IT PROVES (and nothing else can): the quit path goes through the
// native NSAlert sheet — Cmd+Q / the menu is not a webview event, the
// prompt is not a React dialog, and Playwright's Chromium fixtures never
// see either. The dirtying step is a real GUI edit (Format panel >
// Axes > X gridlines Major), not a store call: the sheet must appear
// because the document is dirty, and the process must actually exit
// because the user said Don't Save.
//
// PIN: if the sheet never appears, the first test fails on the wait; if
// Don't Save does not quit, it fails on waitForPidGone; if Cancel
// quits anyway, the second test fails on the process check.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { openSync, writeFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import * as mac from "./helpers/mac-driver.js";

const isMac = process.platform === "darwin";

const PROFILE = process.env.SEQ185_PROFILE ?? "";
const BIN = process.env.SEQ185_BIN ?? "";
const FILE = process.env.SEQ185_FILE ?? "";
const SAVE_PROMPT = "Do you want to save the changes you made to your project?";

let appPid = null;

function requireEnv() {
  assert.ok(
    PROFILE && BIN && FILE,
    "seq185 specs need SEQ185_PROFILE / SEQ185_BIN / SEQ185_FILE (run via e2e/specs/run-mac-gui.sh)",
  );
}

async function launchApp() {
  requireEnv();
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
    // Already gone — the test's own quit did it.
  }
  await mac.waitForPidGone(appPid, { timeout: 15000 });
  mac.setTargetPid(null);
  appPid = null;
}

async function dismissFirstRun() {
  await mac.activateApp();
  // The first-run modals appear asynchronously after React mounts (late
  // under load — the "Help improve Titer?" prompt shows ~35s after launch
  // on a loaded Mac), and while a modal is open the rest of the page is
  // hidden from the AX tree — so poll: dismiss any modal button that
  // appears, until the main UI (Axes) is visible. Axes is checked first,
  // so once the UI is up we return without touching anything. A vanished
  // window throws fast (the launch retry in launchAndReady catches it);
  // a window that stays up but never shows Axes is a real failure.
  const deadline = Date.now() + 120000;
  for (;;) {
    if ((await mac.listWindows()).length === 0) {
      throw new Error("seq185: window vanished while waiting for the webview");
    }
    if (await mac.axExists("button", "Axes")) return;
    if (await mac.axExists("button", "Don't share")) {
      await mac.axClick("button", "Don't share");
      await mac.sleep(500);
      continue;
    }
    if (await mac.axExists("button", "OK")) {
      await mac.axClick("button", "OK");
      await mac.sleep(500);
      continue;
    }
    if (Date.now() > deadline) {
      throw new Error("seq185: webview never became ready (no Axes button 120s after launch)");
    }
    await mac.sleep(1000);
  }
}

/** Launch + dismiss the first-run modals + wait for the webview. A launch
 *  whose window vanishes (the Dec 4 startup race) relaunches instead of
 *  failing the test — up to 5 launches. A window that stays up but never
 *  shows Axes is a real failure and is not retried. */
async function launchAndReady() {
  let lastErr = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      await launchApp();
      await dismissFirstRun();
      return;
    } catch (e) {
      lastErr = e;
      await stopApp();
      if (attempt === 5) throw lastErr;
      if (!/no window|no stable window|window vanished/.test(e.message)) throw e;
    }
  }
  throw lastErr;
}

/** Dirty the open sample through the GUI: Axes > X gridlines Major. */
async function dirtyViaGridlines() {
  await mac.axClick("button", "Axes");
  assert.ok(
    await mac.waitForAx("button", "Major", { timeout: 10000 }),
    "Axes section did not reveal the gridlines controls",
  );
  await mac.axClick("button", "Major", { index: 0 });
  assert.ok(
    await mac.menuItemEnabled("File", "Save"),
    "File > Save is still disabled after the gridlines change — the edit did not land",
  );
}

async function quitViaMenu() {
  const titles = (await mac.menuItems("Titer")).map((i) => i.title);
  assert.ok(
    titles.includes("Quit Titer"),
    `Titer menu has no Quit Titer (saw: ${titles.join(" | ")})`,
  );
  await mac.clickMenuItem("Titer", "Quit Titer");
}

(isMac ? describe : describe.skip)("mac-quit-dialogs: native save prompt on quit", () => {
  afterEach(async () => {
    await stopApp();
  });

  it("quits on Don't Save after the sheet appears", async () => {
    await launchAndReady();
    await dirtyViaGridlines();
    await quitViaMenu();
    const wid = await mac.waitForWindow(SAVE_PROMPT, { timeout: 10000 });
    assert.ok(wid, `save prompt never appeared after Quit (windows: ${JSON.stringify(await mac.listWindows())})`);
    await mac.answerNativeDialog(SAVE_PROMPT, "second");
    assert.ok(
      await mac.waitForPidGone(appPid, { timeout: 20000 }),
      "Titer is still running after Don't Save",
    );
    mac.setTargetPid(null);
    appPid = null;
  });

  it("stays open on Cancel, then quits on Don't Save", async () => {
    await launchAndReady();
    await dirtyViaGridlines();
    await quitViaMenu();
    const wid = await mac.waitForWindow(SAVE_PROMPT, { timeout: 10000 });
    assert.ok(wid, "save prompt never appeared after Quit");
    await mac.answerNativeDialog(SAVE_PROMPT, "third");
    await mac.sleep(1000);
    assert.ok(
      mac.pidAlive(appPid),
      "Titer quit even though the save prompt was answered Cancel",
    );
    assert.ok((await mac.countWindows("")) > 0, "no project window left after Cancel");
    // Clean up properly: quit again and discard.
    await quitViaMenu();
    assert.ok(await mac.waitForWindow(SAVE_PROMPT, { timeout: 10000 }), "save prompt never re-appeared on the second Quit");
    await mac.answerNativeDialog(SAVE_PROMPT, "second");
    assert.ok(
      await mac.waitForPidGone(appPid, { timeout: 20000 }),
      "Titer is still running after the second Don't Save",
    );
    mac.setTargetPid(null);
    appPid = null;
  });

  it("quits a clean project with no prompt at all", async () => {
    await launchAndReady();
    assert.ok(
      !(await mac.menuItemEnabled("File", "Save")),
      "File > Save is enabled on a freshly opened sample — the project is dirty before any edit",
    );
    await quitViaMenu();
    assert.strictEqual(
      await mac.waitForWindow(SAVE_PROMPT, { timeout: 3000 }),
      null,
      "save prompt appeared for a clean project",
    );
    assert.ok(
      await mac.waitForPidGone(appPid, { timeout: 20000 }),
      "Titer is still running after quitting a clean project",
    );
    mac.setTargetPid(null);
    appPid = null;
  });
});
