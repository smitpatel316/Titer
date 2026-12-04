// MAC-MCP-TOGGLE — seq 185 device-route spec: the Settings → AI
// Connections switch starts and stops the in-process MCP server.
//
// MAC-ONLY: skipped on any other platform (describe.skip). Runs under
// `node --test` on the Mac via e2e/specs/run-mac-gui.sh, which sets
// SEQ185_PROFILE (disposable HOME), SEQ185_BIN (the Titer binary) and
// SEQ185_FILE (a copy of the sample project). The spec launches its own
// app instance and kills it by PID — never by name.
//
// WHAT IT PROVES (and nothing else can): the GUI switch — not the
// `mcp_set_enabled` command, not a seeded file — is what starts the
// server. The proof is on the wire: with the switch OFF there is no
// discovery file and nothing listens on 18741–18750; with it ON the
// discovery file names a port, the port accepts a TCP connection, and an
// authenticated MCP `initialize` on /mcp answers with a protocolVersion.
// Toggling OFF again removes the discovery file and closes the port.
// Playwright's fixtures mock `mcp_status` and never start a server, so
// they cannot prove any of this.
//
// PIN: if the switch cannot be found or clicked, the test fails on the
// wait/click; if the toggle does not start the server, it fails on the
// discovery file or the initialize round-trip; if OFF does not stop it,
// it fails on the port still listening.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import * as mac from "./helpers/mac-driver.js";

const isMac = process.platform === "darwin";

const PROFILE = process.env.SEQ185_PROFILE ?? "";
const BIN = process.env.SEQ185_BIN ?? "";
const FILE = process.env.SEQ185_FILE ?? "";
const MCP_DIR = path.join(PROFILE, "Library", "Application Support", "net.smitpatel.helix", "mcp");
const OPT_IN = path.join(MCP_DIR, "mcp-opt-in.json");
const DISCOVERY = path.join(MCP_DIR, "discovery.json");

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
    // Already gone.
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

/** True when something accepts a TCP connection on 127.0.0.1:port. */
function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
    socket.setTimeout(2000, () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForFile(file, { timeout = 15000, gone = false } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if (existsSync(file) !== gone) return true;
    if (Date.now() > deadline) return false;
    await mac.sleep(500);
  }
}

async function waitForPort(port, { timeout = 15000, open = true } = {}) {
  const deadline = Date.now() + timeout;
  for (;;) {
    if ((await portOpen(port)) === open) return true;
    if (Date.now() > deadline) return false;
    await mac.sleep(500);
  }
}

/** An authenticated MCP initialize round-trip; true when the server answers with a protocolVersion. */
async function mcpInitialize(port, token) {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "seq185", version: "1" },
    },
  });
  const res = await fetch(`http://127.0.0.1:${port}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${token}`,
    },
    body,
  });
  const text = await res.text();
  return res.status === 200 && text.includes("protocolVersion");
}

(isMac ? describe : describe.skip)("mac-mcp-toggle: AI Connections switch starts/stops the server", () => {
  afterEach(async () => {
    await stopApp();
  });

  it("toggles the server on and off, proven on the wire", async () => {
    requireEnv();
    // Fresh profile: no opt-in, no discovery, nothing listening.
    assert.ok(!existsSync(OPT_IN), `stale profile: ${OPT_IN} already exists`);
    assert.ok(!existsSync(DISCOVERY), `stale profile: ${DISCOVERY} already exists`);
    for (let port = 18741; port <= 18750; port++) {
      assert.ok(!(await portOpen(port)), `something already listens on 127.0.0.1:${port} before the toggle`);
    }

    await launchAndReady();

    await mac.clickMenuItem("Settings", "AI Connections…");
    assert.ok(
      await mac.waitForAx("checkbox", "Allow AI apps to connect", { timeout: 10000 }),
      "AI Connections dialog did not open (no MCP switch in the AX tree)",
    );
    const before = await mac.axValue("checkbox", "Allow AI apps to connect");
    assert.ok(
      before === 0 || before === false,
      `MCP switch is already on in a fresh profile (value ${JSON.stringify(before)})`,
    );

    // ON: the switch starts the server.
    await mac.axClick("checkbox", "Allow AI apps to connect");
    assert.ok(
      await waitForFile(DISCOVERY, { timeout: 15000 }),
      "no discovery.json appeared after toggling the MCP switch on",
    );
    const discovery = JSON.parse(readFileSync(DISCOVERY, "utf8"));
    // The endpoint is the port: "http://127.0.0.1:18741/mcp" (no separate
    // port field). The token stays in memory only — never logged.
    const m = /^http:\/\/127\.0\.0\.1:(\d+)\/mcp$/.exec(discovery.endpoint ?? "");
    assert.ok(m, `discovery.json names an unexpected endpoint: ${JSON.stringify(discovery.endpoint)}`);
    const port = Number(m[1]);
    assert.ok(
      Number.isInteger(port) && port >= 18741 && port <= 18750,
      `discovery.json names a port outside 18741–18750: ${port}`,
    );
    assert.ok(await waitForPort(port, { timeout: 15000 }), `nothing listens on the discovery port ${port}`);
    assert.ok(await mcpInitialize(port, discovery.token), `MCP initialize on 127.0.0.1:${port}/mcp did not answer with a protocolVersion`);
    assert.strictEqual(
      JSON.parse(readFileSync(OPT_IN, "utf8")).enabled,
      true,
      "opt-in record does not say enabled after toggling on",
    );

    // OFF: the switch stops the server.
    await mac.axClick("checkbox", "Allow AI apps to connect");
    assert.ok(
      await waitForFile(DISCOVERY, { timeout: 15000, gone: true }),
      "discovery.json is still there after toggling the MCP switch off",
    );
    assert.ok(await waitForPort(port, { timeout: 15000, open: false }), `port ${port} still listens after toggling off`);
    assert.strictEqual(
      JSON.parse(readFileSync(OPT_IN, "utf8")).enabled,
      false,
      "opt-in record does not say disabled after toggling off",
    );

    await mac.axClick("button", "Done");
  });
});
