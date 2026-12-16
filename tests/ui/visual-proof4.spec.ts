// Plane4 lane D visual proof: the Round 2-3 graph surfaces that landed
// without a rendered look (density / ridgeline / waterfall, log axes with
// minor ticks, axis breaks, transparent background, inspector agreement).
// Structure + data assertions over the live Plotly figure; screenshots
// from the lane's capture run stay in /tmp (repo commits no baselines).
import { expect, test, type Page } from "./fixtures";

async function openView(page: Page, view: string) {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  await page.setViewportSize({ width: 1200, height: 760 });
  await page.goto(`/tests/ui/visual-proof4.html?view=${view}`);
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
  return pageErrors;
}

test("density plot draws a peaked curve per series with legend and axis titles", async ({ page }) => {
  const pageErrors = await openView(page, "g-density");
  const svg = page.locator(".js-plotly-plot svg.main-svg").filter({ hasText: "Ctrl" }).first();
  await expect(svg.getByText("Ctrl")).toBeVisible();
  await expect(svg.getByText("Treated")).toBeVisible();
  await expect(svg.getByText("Density")).toBeVisible();
  // Ctrl (mean 10) peaks near 0.6; Treated (mean ~20.5) peaks near 0.21.
  const peaks = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll(".js-plotly-plot")).find((d) => ((d as unknown as { data?: Array<{ name: string }> }).data ?? []).some((t) => t.name === "Ctrl")) as unknown as { data: Array<{ name: string; y: number[] }> };
    return el.data.map((t) => ({ name: t.name, peak: Math.max(...t.y) }));
  });
  const ctrl = peaks.find((p) => p.name === "Ctrl");
  const treated = peaks.find((p) => p.name === "Treated");
  expect(ctrl?.peak).toBeGreaterThan(0.45);
  expect(ctrl?.peak).toBeLessThan(0.85);
  expect(treated?.peak).toBeGreaterThan(0.12);
  expect(treated?.peak).toBeLessThan(0.3);
  expect(pageErrors).toEqual([]);
});

test("ridgeline at maximum overlap keeps every peak inside the y range (no flat clipping)", async ({ page }) => {
  const pageErrors = await openView(page, "g-ridge-max");
  const proof = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll(".js-plotly-plot")).find((d) => ((d as unknown as { data?: Array<{ y: number[] }> }).data ?? []).some((t) => (t.y ?? []).length > 100)) as unknown as {
      data: Array<{ name: string; y: number[] }>;
      layout: { yaxis: { range: [number, number] } };
    };
    const top = el.layout.yaxis.range[1];
    const peaks = el.data.map((t) => Math.max(...t.y));
    return { top, maxPeak: Math.max(...peaks), inside: peaks.every((p) => p <= top) };
  });
  // Base (pre-fix) range top was 2.5 while the top ridge peaked at 5, so
  // Plotly clipped all ridges flat at the ceiling — this pin fails there.
  expect(proof.inside).toBe(true);
  expect(proof.maxPeak).toBeLessThanOrEqual(proof.top);
  expect(pageErrors).toEqual([]);
});

test("waterfall bars carry cumulative totals that match the running sum", async ({ page }) => {
  const pageErrors = await openView(page, "g-waterfall");
  const svg = page.locator(".js-plotly-plot svg.main-svg").first();
  for (const label of [
    "A: 10 (cumulative 10)",
    "B: -3 (cumulative 7)",
    "C: 5 (cumulative 12)",
    "D: -2 (cumulative 10)",
    "E: 4 (cumulative 14)",
  ]) {
    await expect(svg.getByText(label)).toBeVisible();
  }
  expect(pageErrors).toEqual([]);
});

test("log10 axes label powers of ten and the inspector AXES panel agrees", async ({ page }) => {
  const pageErrors = await openView(page, "g-logxy");
  const svg = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(svg.getByText("1000").first()).toBeVisible();
  await expect(svg.getByText("100").first()).toBeVisible();
  const types = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll(".js-plotly-plot")).find((d) => (d as unknown as { layout?: { xaxis?: { type?: string } } }).layout?.xaxis?.type === "log") as unknown as {
      layout: { xaxis: { type: string }; yaxis: { type: string } };
    };
    return { x: el.layout.xaxis.type, y: el.layout.yaxis.type };
  });
  expect(types).toEqual({ x: "log", y: "log" });
  await page.getByText("AXES").first().click();
  await expect(page.getByRole("button", { name: "Log10" }).first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("axis break shows both segments' tick ranges on one axis", async ({ page }) => {
  const pageErrors = await openView(page, "g-breakxy");
  const svg = page.locator(".js-plotly-plot svg.main-svg").first();
  await expect(svg.getByText("60").first()).toBeVisible();
  await expect(svg.getByText("800").first()).toBeVisible();
  await expect(svg.getByText("1000").first()).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test("transparent background graph draws on a transparent paper", async ({ page }) => {
  const pageErrors = await openView(page, "g-transparent");
  const paper = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll(".js-plotly-plot")).find((d) => (d as unknown as { layout?: { paper_bgcolor?: string } }).layout?.paper_bgcolor === "rgba(0,0,0,0)") as unknown as { layout: { paper_bgcolor: string } };
    return el.layout.paper_bgcolor;
  });
  expect(paper).toBe("rgba(0,0,0,0)");
  expect(pageErrors).toEqual([]);
});
