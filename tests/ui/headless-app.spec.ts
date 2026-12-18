// Headless app-shell smoke: the real AppShell mounts on the mocked
// bridge with no Mac/GUI, reports the mocked identity, and calls no
// native command the mock does not know. A new unhandled command here
// means new native surface landed without a fake + a case — teach
// tauri-internals-mock.ts and add the case (docs/headless-e2e.md).
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, expectNoUnhandledBridgeCalls, openHeadlessApp } from "./headless-helpers";

// Sweep 133: the mocked version derives from package.json; pin
// against it, not a hardcoded copy that goes stale each release.
const packageVersion = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;

test("app shell mounts headless on the mocked bridge", async ({ page }) => {
  await openHeadlessApp(page);
  const result = await e2e(page, async (app) => ({
    isNative: app.native.isNative,
    version: await app.native.appVersion(),
    commands: app.mock.calls.map((c: { command: string }) => c.command),
  }));
  expect(result.isNative).toBe(true);
  expect(result.version).toBe(packageVersion);
  expect(await expectNoUnhandledBridgeCalls(page)).toEqual([]);
});

test("clipboard round-trips through the bridge", async ({ page }) => {
  await openHeadlessApp(page);
  const result = await e2e(page, async (app) => {
    await app.native.copyTableToClipboard("A\tB\n1\t2", "<table></table>");
    return { text: await app.native.clipboardText(), html: app.mock.clipboard.html };
  });
  expect(result.text).toBe("A\tB\n1\t2");
  expect(result.html).toBe("<table></table>");
});
