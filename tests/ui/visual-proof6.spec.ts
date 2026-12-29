import { expect, test, type Page } from "./fixtures";

// Plane6 lane C visual proof for the #168 graph types (stacked fix):
// raincloud jitter stays on the box side under heavy ties; slopegraph
// endpoint labels de-overlap (tied endpoints) or are omitted whole with
// the note (100 clustered items); the ridgeline top crown is inside its
// axis range; XY density pools replicates (bimodal A); MV density draws
// only the chosen variable. Fixture: visual-proof6.html?view=.
// Cold Vite transform of the Plotly fixture can exceed the default
// 60s test timeout on the first goto (2.38.0 gate: 4 such timeouts,
// all passing on a warm rerun). Give this spec room up front.
test.describe.configure({ timeout: 240_000 });

const open = async (page: Page, view: string) => {
  await page.setViewportSize({ width: 1100, height: 750 });
  await page.goto(`/tests/ui/visual-proof6.html?view=${view}`);
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
};

test("raincloud: tied points stay on the box side, every value drawn", async ({ page }) => {
  await open(page, "raincloud");
  const band = await page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as unknown as { data: { type?: string; x?: number[]; y?: number[] }[] };
    const pts = el.data.find((t) => t.type === "scatter" && Array.isArray(t.y) && t.y.length === 20);
    return pts ? { n: pts.y!.length, min: Math.min(...pts.x!), max: Math.max(...pts.x!) } : null;
  });
  expect(band?.n).toBe(20);
  expect(band!.min).toBeGreaterThanOrEqual(-0.5);
  expect(band!.max).toBeLessThan(0);
  await page.screenshot({ path: "/tmp/plane6-raincloud.png" });
});

test("slopegraph 100 clustered items: labels omitted by name, lines draw", async ({ page }) => {
  await open(page, "slope100");
  await expect(page.getByText(/Endpoint labels are omitted/)).toBeVisible();
  const stats = await page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as unknown as { data: { mode?: string }[] };
    return {
      lines: el.data.filter((t) => t.mode === "lines+markers").length,
      itemLabels: [...document.querySelectorAll(".js-plotly-plot svg text")].filter((t) => /^item\d+$/.test(t.textContent ?? "")).length,
    };
  });
  expect(stats.lines).toBe(100);
  expect(stats.itemLabels).toBe(0);
  await page.screenshot({ path: "/tmp/plane6-slope100.png" });
});

test("slopegraph tied endpoints: labels separated, none overlapping", async ({ page }) => {
  await open(page, "slope8");
  const overlaps = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll(".js-plotly-plot svg text")]
      .map((t) => { const r = t.getBoundingClientRect(); return { text: t.textContent ?? "", x: r.x, y: r.y, h: r.height }; })
      .filter((b) => /^item\d+$/.test(b.text) && b.h > 0);
    let n = 0;
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (Math.abs(a.x - b.x) < 5 && a.y < b.y + b.h && b.y < a.y + a.h) n++;
      }
    return { labels: boxes.length, overlaps: n };
  });
  expect(overlaps.labels).toBe(16);
  expect(overlaps.overlaps).toBe(0);
  await page.screenshot({ path: "/tmp/plane6-slope8.png" });
});

test("ridgeline on XY: top ridge crown inside the axis range", async ({ page }) => {
  await open(page, "ridgelinexy");
  const fit = await page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as unknown as {
      data: { y?: number[] }[];
      layout: { yaxis: { range: number[] } };
    };
    const peak = Math.max(...el.data.flatMap((t) => t.y ?? []));
    return { peak, top: el.layout.yaxis.range[1] };
  });
  expect(fit.peak).toBeLessThanOrEqual(fit.top);
  await page.screenshot({ path: "/tmp/plane6-ridgelinexy.png" });
});

test("density on XY pools grouped replicates: A is bimodal", async ({ page }) => {
  await open(page, "densityxy");
  const humps = await page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as unknown as {
      data: { name?: string; x?: number[]; y?: number[] }[];
    };
    const a = el.data.find((t) => t.name === "A")!;
    const at = (v: number) => a.y![a.x!.reduce((bi, x, i) => (Math.abs(x - v) < Math.abs(a.x![bi] - v) ? i : bi), 0)];
    return { names: el.data.map((t) => t.name), near0: at(0.5), valley: at(5.5), near10: at(10.8) };
  });
  expect(humps.names).toEqual(["A", "B"]);
  expect(humps.near0).toBeGreaterThan(humps.valley * 2);
  expect(humps.near10).toBeGreaterThan(humps.valley * 2);
  await page.screenshot({ path: "/tmp/plane6-densityxy.png" });
});

test("density on MV draws only the chosen variable", async ({ page }) => {
  await open(page, "densitymv");
  const names = await page.evaluate(() => {
    const el = document.querySelector(".js-plotly-plot") as unknown as { data: { name?: string }[] };
    return el.data.map((t) => t.name);
  });
  expect(names).toEqual(["Resp"]);
  await page.screenshot({ path: "/tmp/plane6-densitymv.png" });
});
