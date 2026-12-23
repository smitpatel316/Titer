// Updater flow E2E on the mocked bridge. Batch 1 pinned only the
// prompt wording by calling askToUpdate directly — the manifest
// fetch → decide → prompt → download → apply chain a user actually
// runs (Check for Updates / launch check) had no E2E at all, and the
// mock's setChannelManifest was never called by any spec. These drive
// checkForUpdates itself; the real bundle swap stays a Mac leg.
// Windows is the biggest user base: its manual-download path is
// pinned through the same flow, not just the dialog copy.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const ASSET = { url: "https://example.invalid/Titer.zip", sha256: "0".repeat(64), size: 123 };

function manifest(latest: string) {
  return JSON.stringify({
    version: latest,
    update: ASSET,
    startup: {
      platforms: {
        mac: { latestVersion: latest, minVersion: "0.0.1" },
        windows: { latestVersion: latest, minVersion: "0.0.1" },
        linux: { latestVersion: latest, minVersion: "0.0.1" },
      },
    },
  });
}

async function runCheck(
  page: import("@playwright/test").Page,
  platform: "macos" | "windows",
  latest: string,
  answer: string,
): Promise<{
  checked: boolean;
  dialogs: { label: string; title: string; message: string }[];
  downloads: number;
  applied: { path: string; version: string }[];
  quits: number;
  links: (string | undefined)[];
  unhandled: string[];
}> {
  await openHeadlessApp(page, platform);
  return e2e(page, async (app, arg: { manifest: string; answer: string }) => {
    app.mock.reset();
    // The shell returns manifest TEXT; the page JSON-parses it.
    app.mock.setChannelManifest(arg.manifest);
    app.mock.queueDialogAnswer(arg.answer, "askToUpdate");
    const checked = await app.updates.checkForUpdates(false);
    return {
      checked,
      dialogs: app.mock.shownDialogs.map((d: { label: string; title: unknown; message: unknown }) => ({
        label: d.label,
        title: String(d.title),
        message: String(d.message),
      })),
      downloads: app.mock.callsFor("download_update").length,
      applied: [...app.mock.appliedUpdates],
      quits: app.mock.callsFor("quit_app").length,
      links: app.mock.callsFor("open_link").map((c: { args: { link?: string } }) => c.args?.link),
      unhandled: [...app.mock.unhandled] as string[],
    };
  }, { manifest: manifest(latest), answer });
}

test("macOS: newer manifest + Update Now downloads, applies, and quits to swap", async ({ page }) => {
  const r = await runCheck(page, "macos", "99.0.0", "Update Now");
  expect(r.checked).toBe(true);
  expect(r.dialogs).toContainEqual(
    expect.objectContaining({ label: "askToUpdate", title: expect.stringContaining("99.0.0") }),
  );
  expect(r.downloads).toBe(1);
  expect(r.applied).toEqual([{ path: "/mock/downloads/Titer-update.zip", version: "99.0.0" }]);
  expect(r.quits).toBe(1);
  expect(r.links).toEqual([]);
});

test("macOS: Later downloads nothing and keeps running", async ({ page }) => {
  const r = await runCheck(page, "macos", "99.0.0", "Later");
  expect(r.checked).toBe(true);
  expect(r.dialogs.map((d) => d.label)).toContain("askToUpdate");
  expect(r.downloads).toBe(0);
  expect(r.applied).toEqual([]);
  expect(r.quits).toBe(0);
});

test("up-to-date manifest: manual check says so and never prompts to update", async ({ page }) => {
  const r = await runCheck(page, "macos", "0.0.1", "Update Now");
  expect(r.checked).toBe(true);
  expect(r.dialogs.map((d) => d.label)).not.toContain("askToUpdate");
  expect(r.dialogs).toContainEqual(expect.objectContaining({ title: "Titer is up to date" }));
  expect(r.downloads).toBe(0);
  expect(r.applied).toEqual([]);
});

test("Windows: newer manifest offers the .exe manual download, never in-place install", async ({ page }) => {
  const r = await runCheck(page, "windows", "99.0.0", "Download from GitHub");
  expect(r.checked).toBe(true);
  const prompt = r.dialogs.find((d) => d.label === "askToUpdate");
  expect(prompt?.message).toContain(".exe");
  expect(prompt?.message).toContain("SmartScreen");
  expect(r.links).toEqual(["releases"]);
  expect(r.downloads).toBe(0);
  expect(r.applied).toEqual([]);
  expect(r.quits).toBe(0);
});
