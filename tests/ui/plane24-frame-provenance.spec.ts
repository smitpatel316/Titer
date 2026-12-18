// Plane24 Lane C (Low#64 behavioural half): mounted-frame provenance.
//
// Production already rejects any host-side message whose `event.source`
// is not the isolation frame's own contentWindow
// (src/plugins/isolation-view.tsx, `PluginIsolationWebview`) and the
// frame script only accepts init from its parent
// (public/plugin-isolation.js). The checks.ts pins for those lines are
// static; this spec drives the real mounted component + real frame in
// Chromium and proves the behaviour end to end:
//   (1) a stranger-source `titer-plugin-call` (from the top window and
//       from a second, unrelated iframe) never reaches the host handler
//       and never changes panel state;
//   (2) the own frame's init executes the plugin entry EXACTLY ONCE,
//       even though the host posts init twice (iframe load + ready).
//
// FAIL-base proof (lane report): with the host source check temporarily
// removed in a detached worktree this spec FAILS at assertion (1) — the
// stranger calls reach the recording host. Restored, it passes. On the
// clean base it also passes (the guard is already on main), so the
// clean-base run is proof-only; the broken-guard run is the pin.
import { expect, test } from "./fixtures";

const PLUGIN_ID = "plane24-probe";
const ENTRY_CALL = [{ command: "titer.readTable", args: { from: "entry" } }];

test("isolation frame: stranger-source messages ignored, own init runs exactly once", async ({ page }) => {
  await page.goto("/tests/ui/plane24-frame-provenance.html");

  // The real component mounted the real sandboxed frame.
  const frame = page.locator('iframe[title="Plugin Plane24 Probe"]');
  await expect(frame).toBeVisible({ timeout: 30000 });

  // (2) Own-frame init executed exactly once: the entry's single granted
  // call reached the recording host, and no duplicate followed. The host
  // posts init on iframe load AND on `titer-plugin-ready`; the frame
  // script dedupes the identical second init, so the count stays 1.
  const calls = page.getByTestId("plane24-host-calls");
  await expect.poll(async () => JSON.parse((await calls.textContent()) ?? "[]"), { timeout: 30000 }).toEqual(ENTRY_CALL);
  await page.waitForTimeout(700);
  await expect.poll(async () => JSON.parse((await calls.textContent()) ?? "[]")).toEqual(ENTRY_CALL);

  // (1a) Stranger = the top window itself: call, ready, and error
  // messages carrying the correct pluginId, dispatched from a window
  // that is NOT the frame's contentWindow.
  await page.evaluate((pluginId) => {
    window.postMessage(
      { type: "titer-plugin-call", pluginId, command: "titer.readTable", args: { from: "stranger-top" }, id: 991 },
      "*",
    );
    window.postMessage({ type: "titer-plugin-ready" }, "*");
    window.postMessage({ type: "titer-plugin-error", pluginId, error: "stranger error" }, "*");
  }, PLUGIN_ID);

  // (1b) Stranger = a second, unrelated iframe posting a well-formed
  // plugin call to its parent. Its source is that iframe's window,
  // not the isolation frame's contentWindow.
  await page.evaluate((pluginId) => {
    const stranger = document.createElement("iframe");
    stranger.title = "stranger-frame";
    stranger.srcdoc =
      "<script>parent.postMessage(" +
      JSON.stringify({
        type: "titer-plugin-call",
        pluginId,
        command: "titer.readTable",
        args: { from: "stranger-frame" },
        id: 992,
      }) +
      ", '*');</script>";
    document.body.appendChild(stranger);
  }, PLUGIN_ID);

  // Neither stranger reached the host handler, the panel did not flip
  // to its error state, and the real frame is still mounted.
  await page.waitForTimeout(1000);
  await expect.poll(async () => JSON.parse((await calls.textContent()) ?? "[]")).toEqual(ENTRY_CALL);
  await expect(frame).toBeVisible();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
