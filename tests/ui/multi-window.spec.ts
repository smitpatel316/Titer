// Seq 923 (Round 27 Lane D): two-window Playwright harness — two pages
// (webviews) in one browser context, each running the real per-window
// DialogGate + launch-dialog hook; page B's process backend forwards
// over BroadcastChannel to page A's SharedProcessGate (mocked wire for
// the Rust DialogGateState; see multi-window-fixture.tsx header).
// Covers: cross-window FIFO dialog/render ordering (the seq 750
// symmetric-gate shape in-order, never the native crash itself),
// destroy-while-queued wedge-freedom with the production forget
// trigger simulated, per-window launch-queue phases, and telemetry
// consent storage sync across windows without reload.
import { expect, registerPageDiagnostics, test, type PageDiagnostics } from "./fixtures";

const URL_A = "/tests/ui/multi-window.html?win=project-1&owner=1";
const URL_B = "/tests/ui/multi-window.html?win=project-2";

async function openPair(page: import("@playwright/test").Page) {
  await page.goto(URL_A);
  await expect(page.getByTestId("mw-win")).toHaveText("project-1");
  await page.evaluate(() => {
    const mw = (window as unknown as { __MW__: { clearOrder: () => void } }).__MW__;
    mw.clearOrder();
  });
  const pageB = await page.context().newPage();
  // Sweep 138: register diagnostics BEFORE navigation — registering
  // after goto missed page B's load-time pageerror/console.error
  // (and its initial JS coverage), exactly the errors diagB exists
  // to catch.
  const diagB: PageDiagnostics = await registerPageDiagnostics(pageB);
  await pageB.goto(URL_B);
  await expect(pageB.getByTestId("mw-win")).toHaveText("project-2");
  return { pageB, diagB };
}

async function orderOf(page: import("@playwright/test").Page): Promise<string[]> {
  return page.evaluate(() => {
    const mw = (window as unknown as { __MW__: { order: () => string[] } }).__MW__;
    return mw.order();
  });
}

async function waitForOrder(page: import("@playwright/test").Page, entry: string) {
  await expect
    .poll(async () => (await orderOf(page)).includes(entry), { timeout: 15000 })
    .toBe(true);
}

function mwCall<T>(page: import("@playwright/test").Page, fn: string, arg?: string): Promise<T> {
  return page.evaluate(
    ([f, a]) => {
      const mw = (window as unknown as { __MW__: Record<string, (x?: string) => unknown> }).__MW__;
      return mw[f](a) as T;
    },
    [fn, arg] as [string, string | undefined],
  );
}

type ProcessSnapshot = {
  busy: number;
  showing: { window: string; label: string } | null;
  queued: { window: string; label: string }[];
  rendersQueued: { window: string; label: string }[];
};

async function processSnapshot(page: import("@playwright/test").Page): Promise<ProcessSnapshot> {
  return page.evaluate(() => {
    const mw = (window as unknown as { __MW__: { snapshot: () => { process: ProcessSnapshot } } }).__MW__;
    return mw.snapshot().process;
  });
}

test("cross-window FIFO: dialog and render spans serialize in arrival order across windows", async ({ page }) => {
  const { pageB, diagB } = await openPair(page);

  // A shows a dialog (holds the process slot). B's render must queue
  // behind it — the seq 750 symmetric shape, in-order: no render
  // churn under another window's sheet.
  await mwCall(page, "dialog", "alertA");
  await waitForOrder(page, "project-1:dialog:alertA:show");
  await mwCall(pageB, "render", "figB");
  await expect
    .poll(async () => (await processSnapshot(page)).rendersQueued, { timeout: 15000 })
    .toEqual([{ window: "project-2", label: "figB" }]);
  expect(await orderOf(page)).not.toContain("project-2:render:figB:start");

  // Release A's dialog: B's queued render starts next (FIFO head).
  await mwCall(page, "resolveDialog", "alertA");
  await waitForOrder(page, "project-2:render:figB:start");

  // While B's render runs, A's dialog queues; B's second render must
  // queue BEHIND A's dialog (earlier seq), not jump it.
  await mwCall(page, "dialog", "alertA2");
  await mwCall(pageB, "render", "figB2");
  await expect
    .poll(async () => (await processSnapshot(page)).rendersQueued, { timeout: 15000 })
    .toEqual([{ window: "project-2", label: "figB2" }]);
  await mwCall(pageB, "resolveRender", "figB");
  await waitForOrder(page, "project-1:dialog:alertA2:show");
  // figB2's start must not precede alertA2's show in the shared log.
  expect(await orderOf(page)).not.toContain("project-2:render:figB2:start");

  await mwCall(page, "resolveDialog", "alertA2");
  await waitForOrder(page, "project-2:render:figB2:start");
  await mwCall(pageB, "resolveRender", "figB2");
  await waitForOrder(page, "project-2:render:figB2:end");

  const order = await orderOf(page);
  const seq = order.filter((e) => /:(dialog|render):/.test(e) && !e.includes(":gate:"));
  expect(seq).toEqual([
    "project-1:dialog:alertA:show",
    "project-1:dialog:alertA:hide",
    "project-2:render:figB:start",
    "project-2:render:figB:end",
    "project-1:dialog:alertA2:show",
    "project-1:dialog:alertA2:hide",
    "project-2:render:figB2:start",
    "project-2:render:figB2:end",
  ]);
  await diagB.stopCoverage();
  expect(diagB.pageErrors).toEqual([]);
  expect(diagB.consoleErrors).toEqual([]);
  expect(diagB.coverageErrors).toEqual([]);
});

test("destroyed window's queued dialog does not wedge survivors (forget trigger simulated)", async ({ page }) => {
  const { pageB, diagB } = await openPair(page);

  // A holds the slot; B's dialog queues behind it. Destroy B for real
  // (page close), then fire the production cleanup trigger on the
  // owner (Rust Destroyed -> forgetWindow). Survivors must proceed:
  // B's queued dialog is forgotten, A's next dialog/render grant.
  await mwCall(page, "dialog", "alertA");
  await waitForOrder(page, "project-1:dialog:alertA:show");
  await mwCall(pageB, "dialog", "alertB");
  await expect
    .poll(async () => (await processSnapshot(page)).queued, { timeout: 15000 })
    .toEqual([{ window: "project-2", label: "alertB" }]);

  await diagB.stopCoverage();
  expect(diagB.pageErrors).toEqual([]);
  expect(diagB.consoleErrors).toEqual([]);
  expect(diagB.coverageErrors).toEqual([]);
  await pageB.close();
  await mwCall(page, "forget", "project-2");
  await expect
    .poll(async () => (await processSnapshot(page)).queued, { timeout: 15000 })
    .toEqual([]);

  await mwCall(page, "resolveDialog", "alertA");
  await mwCall(page, "render", "figA");
  await waitForOrder(page, "project-1:render:figA:start");
  await mwCall(page, "resolveRender", "figA");
  await waitForOrder(page, "project-1:render:figA:end");

  const snap = await processSnapshot(page);
  expect(snap.busy).toBe(0);
  expect(snap.showing).toBeNull();
  // B never showed: its dialog was forgotten while queued, not presented posthumously.
  expect(await orderOf(page)).not.toContain("project-2:dialog:alertB:show");
});

test("storage sync: consent toggled in window A re-reads in window B without reload", async ({ page }) => {
  const { pageB, diagB } = await openPair(page);
  await expect(pageB.getByTestId("consent-usage")).toHaveText("off");

  await page.evaluate(() => {
    const mw = (window as unknown as { __MW__: { setConsentUsage: (on: boolean) => void } }).__MW__;
    mw.setConsentUsage(true);
  });
  await expect(page.getByTestId("consent-usage")).toHaveText("on");
  // The storage event fires in the OTHER window: B re-dispatches
  // consent-changed (sweep 131 installTelemetryConsentStorageSync)
  // and its indicator re-reads — no reload, no reopen.
  await expect(pageB.getByTestId("consent-usage")).toHaveText("on");

  await pageB.evaluate(() => {
    const mw = (window as unknown as { __MW__: { setConsentUsage: (on: boolean) => void } }).__MW__;
    mw.setConsentUsage(false);
  });
  await expect(page.getByTestId("consent-usage")).toHaveText("off");
  await expect(pageB.getByTestId("consent-usage")).toHaveText("off");
  await diagB.stopCoverage();
  expect(diagB.pageErrors).toEqual([]);
  expect(diagB.consoleErrors).toEqual([]);
  expect(diagB.coverageErrors).toEqual([]);
});

test("launch dialog queue in-window: pending higher priority blocks, withdraw unblocks", async ({ page }) => {
  const { diagB } = await openPair(page);
  const setPhase = (id: string, phase: string) =>
    page.evaluate(
      ([i, p]) => {
        const mw = (window as unknown as { __MW__: { setPhase: (id: string, phase: string) => void } }).__MW__;
        mw.setPhase(i, p);
      },
      [id, phase] as [string, string],
    );

  // Welcome (higher priority) is still deciding; What's New ready
  // must wait its turn behind the pending declaration.
  await setPhase("welcome", "pending");
  await setPhase("whats-new", "ready");
  await expect(page.getByTestId("granted-whats-new")).toBeHidden();
  await expect(page.getByTestId("granted-welcome")).toBeHidden();

  // Welcome settles ready: it presents first (priority order).
  await setPhase("welcome", "ready");
  await expect(page.getByTestId("granted-welcome")).toBeVisible();
  await expect(page.getByTestId("granted-whats-new")).toBeHidden();

  // Welcome withdraws (closed/unmounted): What's New presents next.
  await setPhase("welcome", "off");
  await expect(page.getByTestId("granted-whats-new")).toBeVisible();
  await setPhase("whats-new", "off");
  await expect(page.getByTestId("granted-whats-new")).toBeHidden();
  await diagB.stopCoverage();
  expect(diagB.pageErrors).toEqual([]);
  expect(diagB.consoleErrors).toEqual([]);
  expect(diagB.coverageErrors).toEqual([]);
});
