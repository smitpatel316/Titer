// Drag-to-edit flow gates E2E (Smit hands-on QA Dec 20 2026): drew
// Gate 1 on the Flow Dot Plot, asked how to adjust the rectangle —
// there were no drag handles, only numeric edit on the sample sheet.
// Also pins exactly one "All events" in the Population dropdown
// (the root population duplicated the synthetic option). Mocked
// Tauri bridge; synthetic fixture only, never Mansi files.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const fcsBytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
const packageVersion: string = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
).version;

test("flow gate: drag edge resizes, stats change, bounds persist save/reopen; one All events", async ({ page }) => {
  test.setTimeout(360000);
  await page.addInitScript((version) => {
    localStorage.setItem("titer.flow.enabled", "1");
    localStorage.setItem("titer.whats-new-seen", version);
  }, packageVersion);
  const decline = page.getByRole("button", { name: "Don't share", exact: true });
  await page.addLocatorHandler(decline, async () => { await decline.click(); });
  await openHeadlessApp(page);
  await e2e(page, (app, bytes) => {
    app.mock.setFileBytes("/mock/home/fortessa-mock-comp.fcs", bytes);
  }, fcsBytes);
  await page.waitForFunction(() => {
    const app = (window as unknown as { __TITER_E2E_APP__: { mock: { calls: { command: string; args: { event?: string } }[] } } }).__TITER_E2E_APP__;
    return app.mock.calls.some((c) => c.command === "plugin:event|listen" && c.args?.event === "open-in-tab");
  });
  await e2e(page, (app) =>
    app.mock.emitEvent("tauri://drag-drop", { paths: ["/mock/home/fortessa-mock-comp.fcs"], position: { x: 0, y: 0 } }),
  );
  await expect(page.getByText(/10,000 events/).first()).toBeVisible({ timeout: 30000 });
  await page.getByRole("button", { name: "Flow dot plot" }).first().click();
  const plot = page.locator(".js-plotly-plot").first();
  await expect(plot.locator("text", { hasText: "capped for speed" }).first()).toBeVisible({ timeout: 90000 });

  // Draw a rectangle gate over the cloud (data-space via Plotly axes).
  const toPx = () =>
    page.evaluate(() => {
      const el = document.querySelector(".js-plotly-plot") as unknown as {
        _fullLayout: {
          xaxis: { _offset: number; _length: number; range: [number, number] };
          yaxis: { _offset: number; _length: number; range: [number, number] };
          shapes?: { name?: string; x0?: number; x1?: number; y0?: number; y1?: number }[];
        };
        getBoundingClientRect: () => DOMRect;
      };
      const rect = el.getBoundingClientRect();
      const { xaxis, yaxis, shapes } = el._fullLayout;
      const px = (v: number) =>
        rect.left + xaxis._offset + ((v - xaxis.range[0]) / (xaxis.range[1] - xaxis.range[0])) * xaxis._length;
      const py = (v: number) =>
        rect.top + yaxis._offset + (1 - (v - yaxis.range[0]) / (yaxis.range[1] - yaxis.range[0])) * yaxis._length;
      const gate = shapes?.find((s) => s.name?.startsWith("flow-gate:"));
      return {
        draw: { x0: px(30000), y0: py(40000), x1: px(90000), y1: py(10000) },
        gate: gate
          ? { x0: gate.x0!, x1: gate.x1!, y0: gate.y0!, y1: gate.y1!, east: { x: px(gate.x1!), y: py((gate.y0! + gate.y1!) / 2) }, shrinkTo: px(45000) }
          : null,
      };
    });
  const { draw } = await toPx();
  await page.getByRole("button", { name: "Rectangle gate" }).click();
  await page.mouse.move(draw.x0, draw.y0);
  await page.mouse.down();
  await page.mouse.move(draw.x1, draw.y1, { steps: 12 });
  await page.mouse.up();
  const stats = page.getByRole("list", { name: "Population statistics" });
  await expect(stats.getByText(/Gate 1: [1-9][\d,]* events/)).toBeVisible({ timeout: 30000 });
  const countOf = async () => {
    const text = await stats.innerText();
    return Number(text.match(/Gate 1: ([\d,]+) events/)![1].replace(/,/g, ""));
  };
  const before = await countOf();
  expect(before).toBeGreaterThan(0);

  // Exactly one "All events" in the Population dropdown.
  const population = page.getByRole("combobox", { name: "Population", exact: true });
  await expect(population.locator("option", { hasText: /^All events$/ })).toHaveCount(1);
  await expect(page.getByText(/Drag a gate to move it/)).toBeVisible();

  // Drag the gate's east edge left: the gate shrinks, stats follow.
  const { gate } = await toPx();
  if (!gate) throw new Error("gate shape not named in layout");
  await page.mouse.move(gate.east.x, gate.east.y);
  await page.mouse.down();
  await page.mouse.move(gate.shrinkTo, gate.east.y, { steps: 12 });
  await page.mouse.up();
  await expect.poll(countOf, { timeout: 30000 }).toBeLessThan(before);
  const after = await countOf();

  // Save / reopen: edited bounds persist in the serialized project.
  const saved = await e2e(page, (app) => {
    const text = app.projectFile.serializeProjectFile(app.doc.project());
    const parsed = app.projectFile.parseProjectText(text);
    if ("error" in parsed) return { error: parsed.error as string };
    const nodes = Object.values(parsed.project.nodes) as {
      type: string;
      flowSample?: { gating?: { populations: { name: string; predicate?: { kind: string; xMax?: number } }[] } };
    }[];
    const sample = nodes.find((n) => n.type === "sample");
    const gatePop = sample?.flowSample?.gating?.populations.find((p) => p.name === "Gate 1");
    app.doc.loadProject({ ...parsed.project, filePath: "/mock/home/gate-edit.hlx" });
    return { xMax: gatePop?.predicate?.xMax };
  });
  expect(saved.error).toBeUndefined();
  expect(saved.xMax).toBeLessThan(gate.x1);
  expect(saved.xMax).toBeGreaterThan(gate.x0);
  await expect(stats.getByText(new RegExp(`Gate 1: ${after.toLocaleString("en-US")} events`))).toBeVisible({
    timeout: 30000,
  });
  await page.screenshot({ path: "test-results/flow-gate-edit.png" });
});
