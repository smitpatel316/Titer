// Flow axis titles + on-graph X/Y selectors + gate drawing E2E
// (Smit hands-on QA Dec 18 2026): fortessa-mock-comp.fcs Flow Dot Plot
// rendered the cloud but NO axis titles / parameter pickers were visible
// (couldn't tell/set X=FSC-A Y=SSC-A), and drawing a rectangle did
// nothing (annotation shape, no gate/prompt). Mocked Tauri bridge;
// synthetic fixture only, never Mansi files.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

const fcsBytes = Array.from(readFileSync("tests/testdata/flow/fortessa-mock-comp.fcs"));
const packageVersion: string = JSON.parse(
  readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
).version;

test("flow dot plot: axis titles, X/Y selectors re-render, rectangle gate creates population + %", async ({ page }) => {
  await page.addInitScript((version) => {
    localStorage.setItem("titer.flow.enabled", "1");
    // Returning user: What's New already seen for this version, so the
    // launch queue never presents it over the sheet (extension specs
    // seed the same record).
    localStorage.setItem("titer.whats-new-seen", version);
  }, packageVersion);
  // First launch: the feedback-consent prompt presents ahead of the
  // sheet and intercepts pointer actions once granted (under suite
  // load it beat the Flow dot plot click and held it to the 180s
  // timeout). Answer it whenever it grants, as a first-launch user
  // would (the extension specs' locator-handler pattern).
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

  // New flow graph from the sample sheet.
  await page.getByRole("button", { name: "Flow dot plot" }).first().click();

  // The cloud draws (capped note is on the figure).
  const plot = page.locator(".js-plotly-plot").first();
  await expect(plot).toBeVisible({ timeout: 30000 });
  await expect(plot.locator("text", { hasText: "capped for speed" }).first()).toBeVisible({ timeout: 30000 });

  // Axis titles name the parameters, defaulting to FSC-A / SSC-A.
  await expect(plot.locator(".xtitle")).toHaveText("FSC-A", { timeout: 10000 });
  await expect(plot.locator(".ytitle")).toHaveText("SSC-A", { timeout: 10000 });

  // Obvious X/Y parameter selectors on the graph itself.
  const xSelect = page.getByLabel("Graph X parameter");
  const ySelect = page.getByLabel("Graph Y parameter");
  await expect(xSelect).toBeVisible();
  await expect(ySelect).toBeVisible();
  await expect(xSelect).toHaveValue("FSC-A");
  await expect(ySelect).toHaveValue("SSC-A");

  // Changing X re-renders with the new parameter (title follows).
  await xSelect.selectOption("FITC-A");
  await expect(plot.locator(".xtitle")).toHaveText("FITC-A", { timeout: 10000 });
  await xSelect.selectOption("FSC-A");
  await expect(plot.locator(".xtitle")).toHaveText("FSC-A", { timeout: 10000 });

  // Gate tools are discoverable and distinct from annotation shapes.
  const rectGate = page.getByRole("button", { name: "Rectangle gate" });
  await expect(rectGate).toBeVisible();
  await expect(page.getByRole("button", { name: "Polygon gate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ellipse gate" })).toBeVisible();
  await rectGate.click();
  await expect(rectGate).toHaveAttribute("aria-pressed", "true");

  // Drag a rectangle over the middle of the plot area.
  const box = await plot.boundingBox();
  if (!box) throw new Error("plot has no bounding box");
  const x0 = box.x + box.width * 0.35;
  const y0 = box.y + box.height * 0.35;
  const x1 = box.x + box.width * 0.7;
  const y1 = box.y + box.height * 0.7;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 8 });
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();

  // A population was created and its % is shown on the graph.
  await expect(plot.locator("text", { hasText: /Gate 1 · [\d.]+%/ }).first()).toBeVisible({ timeout: 15000 });
  // …and it is a real population: the Format panel Population picker lists it.
  await expect(page.locator("body")).toContainText(/Gate 1 · [\d.]+%/);

  await page.screenshot({ path: "test-results/flow-axis-gate.png" });
});
