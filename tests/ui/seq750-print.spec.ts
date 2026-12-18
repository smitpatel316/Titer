// Lane F (plane30) seq 750 residual: window.print() presented the
// native print panel with no dialog gate. printDocument() now shows
// through dialogGate.runDialog("print", …) holding the slot until
// afterprint. Headless mocked-bridge evidence ONLY (Chromium panel
// stubbed): serialization of the presentation, never a native Mac
// WebKit crash proof — see the PR Mac proof plan.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.beforeEach(async ({ page }) => {
  await openHeadlessApp(page);
  await page.evaluate(() => {
    const w = window as unknown as { __prints: string[] };
    w.__prints = [];
    window.print = () => {
      w.__prints.push("print");
    };
  });
});

const printsOn = (page: import("@playwright/test").Page) =>
  page.evaluate(() => (window as unknown as { __prints: string[] }).__prints.length);

const dispatchAfterprint = (page: import("@playwright/test").Page) =>
  page.evaluate(() => window.dispatchEvent(new Event("afterprint")));

test("print requested during a render span queues until the span ends", async ({ page }) => {
  await e2e(page, async (app) => {
    const w = window as unknown as { __releaseRender?: () => void; __printing?: Promise<void> };
    const span = app.dialogGate.withRender(
      "figure-export",
      () =>
        new Promise<void>((r) => {
          w.__releaseRender = r;
        }),
    );
    w.__printing = app.native.printDocument();
    (w as unknown as { __span?: Promise<unknown> }).__span = span;
  });
  await expect.poll(async () => e2e(page, async (app) => app.dialogGate.snapshot().queued)).toEqual(["print"]);
  expect(await printsOn(page)).toBe(0);

  await page.evaluate(() => {
    (window as unknown as { __releaseRender?: () => void }).__releaseRender?.();
  });
  await expect.poll(async () => printsOn(page), { timeout: 15000 }).toBe(1);

  // The slot is held until afterprint: a second print still queues.
  await e2e(page, async (app) => {
    const w = window as unknown as { __printing2?: Promise<void> };
    w.__printing2 = app.native.printDocument();
  });
  await expect.poll(async () => e2e(page, async (app) => app.dialogGate.snapshot().queued)).toEqual(["print"]);
  expect(await printsOn(page)).toBe(1);

  await dispatchAfterprint(page);
  await expect.poll(async () => printsOn(page), { timeout: 15000 }).toBe(2);
  await dispatchAfterprint(page);
  await page.evaluate(async () => {
    const w = window as unknown as { __printing?: Promise<void>; __printing2?: Promise<void> };
    await w.__printing;
    await w.__printing2;
  });
  const finalSnap = await e2e(page, async (app) => app.dialogGate.snapshot());
  expect(finalSnap.busy).toBe(0);
  expect(finalSnap.showing).toBeNull();
  expect(finalSnap.queued).toEqual([]);
});

test("print queues behind a showing dialog and presents after it dismisses", async ({ page }) => {
  await e2e(page, async (app) => {
    const w = window as unknown as { __releaseDialog?: (v: string) => void; __printing?: Promise<void> };
    const showing = app.dialogGate.runDialog(
      "alert",
      () =>
        new Promise<string>((r) => {
          w.__releaseDialog = r;
        }),
    );
    (w as unknown as { __showing?: Promise<unknown> }).__showing = showing;
    w.__printing = app.native.printDocument();
  });
  await expect.poll(async () => e2e(page, async (app) => app.dialogGate.snapshot().queued)).toEqual(["print"]);
  expect(await printsOn(page)).toBe(0);

  await page.evaluate(() => {
    (window as unknown as { __releaseDialog?: (v: string) => void }).__releaseDialog?.("ok");
  });
  await expect.poll(async () => printsOn(page), { timeout: 15000 }).toBe(1);
  await dispatchAfterprint(page);
  await page.evaluate(async () => {
    await (window as unknown as { __printing?: Promise<void> }).__printing;
  });
  const snap = await e2e(page, async (app) => app.dialogGate.snapshot());
  expect(snap.showing).toBeNull();
  expect(snap.queued).toEqual([]);
});
