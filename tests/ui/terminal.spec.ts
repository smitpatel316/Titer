// 2.0.22: the in-app terminal — the computer's CLI inside Titer, one
// shell in a toggleable bottom dock, xterm.js up front and a portable-pty
// shell behind it. The shell here is the fixture's mock (a real pty needs
// the Tauri shell); the Mac gate proves the same panel against a live
// shell — open the panel, run a command, see live output.
import { expect, test } from "./fixtures";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1120, height: 720 });
  await page.goto("/tests/ui/terminal.html");
});

async function terminalText(page: import("./fixtures").Page): Promise<string> {
  return (await page.locator(".xterm-rows").innerText()) ?? "";
}

// Clicking focuses the terminal: the click target is the terminal-view
// container, not `.xterm-rows` — xterm.js's `.xterm-screen` overlay
// covers the rows and intercepts pointer events, so a click on the rows
// never lands (Playwright refuses it as intercepted).

test("terminal panel opens and renders with the project folder as its working directory", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await expect(panel.getByText("Terminal", { exact: true })).toBeVisible();
  // The shell starts in the open project's folder, not home.
  await expect(panel.getByText("/bin/zsh — /Users/smit/work")).toBeVisible();
  // The prompt renders: xterm.js is alive, not an empty box.
  await expect.poll(() => terminalText(page)).toContain("$");
});

test("a typed command runs and its output appears", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type("echo hello");
  await page.keyboard.press("Enter");
  await expect.poll(() => terminalText(page)).toContain("hello");
  // The typed command itself is echoed, and a fresh prompt follows.
  await expect.poll(() => terminalText(page)).toContain("echo hello");
});

test("exit status is shown when the shell exits, and Restart opens a new shell", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type("false");
  await page.keyboard.press("Enter");
  // A failing command ends the session with its status — shown in the
  // header and in the scrollback, never just "done".
  await expect(panel.getByTestId("terminal-exit-status")).toHaveText("Exited with code 1");
  await expect.poll(() => terminalText(page)).toContain("Exited with code 1");
  await panel.getByRole("button", { name: "Restart" }).click();
  await expect(panel.getByTestId("terminal-exit-status")).toHaveCount(0);
  await expect.poll(() => terminalText(page)).toContain("$");
});

test("Ctrl-C interrupts a running command without killing the shell", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type("sleep 30");
  await page.keyboard.press("Enter");
  // The long command is running (sweep 171): poll the mock
  // transport's running state. The old echoed-line + single-$
  // condition was already true BEFORE Enter (typed line echoed,
  // initial prompt still the only $), so it proved nothing and
  // Ctrl-C could land on an unsubmitted line. running is null
  // until Enter submits, so this is false pre-Enter.
  await expect
    .poll(() => page.evaluate(() =>
      (window as unknown as {
        __TITER_TERMINAL_TRANSPORT__?: { running: string | null };
      }).__TITER_TERMINAL_TRANSPORT__?.running ?? null))
    .toBe("sleep 30");
  await page.keyboard.press("Control+c");
  await expect.poll(() => terminalText(page)).toContain("^C");
  // The shell survives the interrupt: a fresh prompt, and a new command runs.
  await expect.poll(() => terminalText(page)).toContain("$");
  await page.keyboard.type("echo back");
  await page.keyboard.press("Enter");
  await expect.poll(() => terminalText(page)).toContain("back");
});

test("close/reopen keeps the session: the output is still there", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type("echo kept");
  await page.keyboard.press("Enter");
  await expect.poll(() => terminalText(page)).toContain("kept");
  await page.getByRole("button", { name: "Toggle terminal" }).click();
  await expect(panel).toBeHidden();
  await page.getByRole("button", { name: "Toggle terminal" }).click();
  await expect(panel).toBeVisible();
  // Same session, same scrollback — closing only hid the panel.
  await expect.poll(() => terminalText(page)).toContain("kept");
  await expect.poll(() => terminalText(page)).toContain("$");
});

test("the dock stays inside the window and the sheet reflows around it", async ({ page }) => {
  const panel = page.getByTestId("terminal-panel");
  await expect(panel).toBeVisible();
  await page.getByTestId("terminal-view").click();
  await page.keyboard.type("echo hello");
  await page.keyboard.press("Enter");
  await expect.poll(() => terminalText(page)).toContain("hello");
  // The dock + status bar stay inside the window.
  const panelBox = await panel.boundingBox();
  expect(panelBox).not.toBeNull();
  expect(panelBox!.y + panelBox!.height).toBeLessThanOrEqual(720);
  const statusBox = await page.getByTestId("statusbar").boundingBox();
  expect(statusBox).not.toBeNull();
  expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(720);
  // The sheet ends where the dock begins — the dock is a flex sibling
  // the sheet reflows around, not an overlay.
  const sheetBox = await page.getByTestId("sheet").boundingBox();
  expect(sheetBox).not.toBeNull();
  expect(Math.abs(sheetBox!.y + sheetBox!.height - panelBox!.y)).toBeLessThanOrEqual(1);
});
