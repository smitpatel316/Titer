// Headless migration batch 1: seq-750 dialog serialization.
// Mac original: the crash reproduced only in the GUI E2E (native sheet
// over Plotly export churn, cross-window in 2.6.1); the JS/process gate
// logic itself needs no Mac — it runs here against the real native.ts
// dialog path + the real SharedProcessGate behind the mocked bridge.
// The native sheet presentation remains a Mac-only checklist leg.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.beforeEach(async ({ page }) => {
  await openHeadlessApp(page);
});

test("dialog requested during a render span queues until the span ends", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Ok");
    let releaseRender!: () => void;
    const render = app.dialogGate.withRender(
      "figure-export",
      () => new Promise<void>((r) => { releaseRender = r; }),
    );
    let shownDuringRender = -1;
    const dialog = app.native.alert("Export done", "detail").then(() => "dismissed");
    await new Promise((r) => setTimeout(r, 50));
    shownDuringRender = app.mock.shownDialogs.length;
    const snapshot = app.dialogGate.snapshot();
    releaseRender();
    await render;
    const outcome = await dialog;
    return { shownDuringRender, queued: snapshot.queued, busy: snapshot.busy, outcome, shown: app.mock.shownDialogs.length };
  });
  expect(result.shownDuringRender).toBe(0);
  expect(result.busy).toBe(1);
  expect(result.queued).toEqual(["alert"]);
  expect(result.outcome).toBe("dismissed");
  expect(result.shown).toBe(1);
});

test("cross-window: another window's render span blocks this window's dialog", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Delete");
    // Window B starts a Plotly export; window A (this page) asks to delete.
    await app.mock.beginRenderAs("project-2", "plotly-export");
    let settled = false;
    const dialog = app.native.confirmDelete("Delete table?", "detail").then((v: boolean) => {
      settled = true;
      return v;
    });
    await new Promise((r) => setTimeout(r, 50));
    const shownWhileBusy = app.mock.shownDialogs.length;
    const gateWhileBusy = app.mock.gateSnapshot();
    await app.mock.endRenderAs("project-2", "plotly-export");
    const answer = await dialog;
    return { shownWhileBusy, busy: gateWhileBusy.busy, settled, answer, shown: app.mock.shownDialogs.length };
  });
  expect(result.shownWhileBusy).toBe(0);
  expect(result.busy).toBe(1);
  expect(result.answer).toBe(true);
  expect(result.shown).toBe(1);
});

test("dialogs present FIFO, one at a time, answers map to callers", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Don't Save", "askToSave");
    app.mock.queueDialogAnswer("Cancel", "confirmDelete");
    const order: string[] = [];
    const save = app.native.askToSave().then((v: string) => { order.push(`save:${v}`); return v; });
    const del = app.native.confirmDelete("Delete?", "d").then((v: boolean) => { order.push(`delete:${v}`); return v; });
    const [saveAnswer, deleteAnswer] = await Promise.all([save, del]);
    return {
      saveAnswer,
      deleteAnswer,
      order,
      labels: app.mock.shownDialogs.map((d: { label: string }) => d.label),
    };
  });
  expect(result.saveAnswer).toBe("discard");
  expect(result.deleteAnswer).toBe(false);
  expect(result.labels).toEqual(["askToSave", "confirmDelete"]);
  expect(result.order).toEqual(["save:discard", "delete:false"]);
});

test("a destroyed window's span cannot wedge survivors (forgetWindow)", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queueDialogAnswer("Ok");
    await app.mock.beginRenderAs("project-9", "export");
    const dialog = app.native.alert("Hi", "d").then(() => "dismissed");
    await new Promise((r) => setTimeout(r, 30));
    const shownBeforeForget = app.mock.shownDialogs.length;
    app.mock.forgetWindow("project-9");
    const outcome = await dialog;
    return { shownBeforeForget, outcome, gate: app.mock.gateSnapshot() };
  });
  expect(result.shownBeforeForget).toBe(0);
  expect(result.outcome).toBe("dismissed");
  expect(result.gate.busy).toBe(0);
  expect(result.gate.showing).toBeNull();
});

test("mock gate passes exempt and slot id through (sweep 133)", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    // Another window's dialog holds the slot; an exempt span from
    // this window must PARK (Rust semantics), not register at once
    // — the mock used to drop `exempt`, and the twin granted it.
    const slotId = await app.mock.beginRenderAs("project-2", "hold").then(async () => {
      // beginRenderAs is a span; use the dialog slot via a queued
      // answer instead: acquire through the bridge directly.
      await app.mock.endRenderAs("project-2", "hold");
      return null;
    });
    void slotId;
    const internals = (window as unknown as { __TAURI_INTERNALS__: { invoke: (c: string, a?: unknown) => Promise<unknown> } }).__TAURI_INTERNALS__;
    const id = (await internals.invoke("dialog_gate_acquire", { label: "alert" })) as number;
    let exemptSettled = false;
    const exemptSpan = internals
      .invoke("dialog_gate_begin", { label: "nested", exempt: true })
      .then(() => { exemptSettled = true; });
    await new Promise((r) => setTimeout(r, 50));
    const settledUnderOwnDialog = exemptSettled;
    const busyUnderOwnDialog = app.mock.gateSnapshot().busy;
    await internals.invoke("dialog_gate_end", { label: "nested", exempt: true });
    // Stale release by wrong slot id must not free the slot.
    await internals.invoke("dialog_gate_release", { label: "alert", id: id + 999 });
    const showingAfterStale = app.mock.gateSnapshot().showing;
    await internals.invoke("dialog_gate_release", { label: "alert", id });
    await exemptSpan;
    return { id, settledUnderOwnDialog, busyUnderOwnDialog, showingAfterStale, gate: app.mock.gateSnapshot() };
  });
  expect(typeof result.id).toBe("number");
  expect(result.settledUnderOwnDialog).toBe(true);
  expect(result.busyUnderOwnDialog).toBe(1);
  expect(result.showingAfterStale).toEqual({ window: "main", label: "alert" });
  expect(result.gate.showing).toBeNull();
  expect(result.gate.busy).toBe(0);
});

test("save picker answers through the gate and ensures the extension", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    app.mock.reset();
    app.mock.queuePickAnswer("/mock/home/figure");
    const picked = await app.native.pickSavePath("Export figure", "figure.png", "PNG", "png");
    app.mock.queuePickAnswer(null);
    const cancelled = await app.native.pickSavePath("Export figure", "figure.png", "PNG", "png");
    return { picked, cancelled, commands: app.mock.calls.map((c: { command: string }) => c.command) };
  });
  expect(result.picked).toBe("/mock/home/figure.png");
  expect(result.cancelled).toBeNull();
  expect(result.commands.filter((c: string) => c === "plugin:dialog|save")).toHaveLength(2);
});
