// Plane 30 lane E (M6 stale-consent residual): the guarded-frame
// fixture (tests/ui/plugin-import.html) mounts the REAL
// usePluginHostRouter and holds each message() prompt open until
// the test answers it, so queueing and tab-switch timing are
// deterministic. Simulated-bridge evidence only — no native dialog
// or hosted-desktop claim. Node-level pins for the same behaviours
// live in tests/plane30/373-m6-residual.ts.
import { createHash } from "node:crypto";
import { expect, test } from "./fixtures";

test("five concurrent captures present one confirmation (M6)", async ({ page }) => {
  await page.goto("/tests/ui/plugin-import.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByText("Ready")).toBeVisible();
  await page.getByText("Create plate").click();
  const done = frame.locator("body").evaluate(async () => {
    const host = (window as unknown as { titer: {
      captureTable: (args: object) => Promise<{ snapshotId: string }>;
    } }).titer;
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => host.captureTable({ action: "capture" })),
    );
    return {
      fulfilled: results.filter((r) => r.status === "fulfilled").length,
      snapshots: new Set(results.map((r) => r.status === "fulfilled" ? r.value.snapshotId : "")).size,
    };
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Selected plate");
  await dialog.getByText("Share", { exact: true }).click();
  expect(await done).toEqual({ fulfilled: 5, snapshots: 5 });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("consent queued behind another dialog never presents after a tab switch (M6)", async ({ page }) => {
  await page.goto("/tests/ui/plugin-import.html");
  const frame = page.frameLocator("iframe");
  await expect(frame.getByText("Ready")).toBeVisible();
  await page.getByText("Create plate").click();
  const csv = Buffer.from("Sample,A,B\nS1,1,2\n");
  // The frame script stages itself with body-text markers the test
  // polls (the sandboxed frame cannot read the parent DOM):
  // "confirm-queued" is written only after a FIFO broker probe
  // issued after the import confirm has answered, which proves the
  // host received the confirm and queued it behind the held capture
  // dialog. Only then does the test switch tab and answer capture.
  const frameBody = frame.locator("body");
  const evidencePromise = frameBody.evaluate(async (_, fixture) => {
    const host = (window as unknown as { titer: {
      captureTable: (args: object) => Promise<{ snapshotId: string }>;
      importCsv: (args: object) => Promise<{ operationId: string; confirmed: boolean }>;
    } }).titer;
    const settle = (p: Promise<unknown>) => p.then(
      (v) => `ok:${JSON.stringify(v)}`,
      (err: unknown) => `err:${String(err)}`,
    );
    const capture = settle(host.captureTable({ action: "capture" }));
    document.body.textContent = "capture-called";
    const { operationId } = await host.importCsv({ action: "target" });
    const importing = settle(host.importCsv({ action: "confirm", operationId, name: "Results",
      releaseSource: { origin: "https://test.invalid", labId: "lab", runId: "run", packageId: "pkg", version: 1,
        csvSha256: fixture.digest } }));
    await host.captureTable({ action: "check", snapshotId: "probe" }).catch(() => undefined);
    document.body.textContent = "confirm-queued";
    const [captureResult, importResult] = await Promise.all([capture, importing]);
    return { captureResult, importResult };
  }, { digest: createHash("sha256").update(csv).digest("hex") });
  await expect.poll(async () => frameBody.innerText(), { message: "capture fired" })
    .toMatch(/capture-called|confirm-queued/);
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Selected plate");
  await expect.poll(async () => frameBody.innerText(), { message: "confirm queued in the gate" })
    .toBe("confirm-queued");
  await page.getByText("New tab").click();
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await dialog.getByText("Share", { exact: true }).click();
  const evidence = await evidencePromise;
  expect(evidence.captureResult).toMatch(/changed|cancelled/);
  expect(evidence.importResult).toMatch(/destination changed/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("0 linked tables");
});
