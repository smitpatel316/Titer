import { expect, test } from "./fixtures";

// Round 28 fallthrough (headless, mocked bridge fixture pattern — no
// Tauri backend): a three-group table draws two Cumming difference
// slots (shared control, seeds 940/941) with half-violins and seeded
// BCa whiskers, and a paired-ratio table draws its ratio bootstrap on
// the right log axis. Endpoints are pinned in
// tests/plane28/cumming-log-ratio.ts against an independent Python
// derivation.

type FigTrace = {
  type?: string;
  mode?: string;
  name?: string;
  x?: number[];
  y?: number[];
  side?: string;
  yaxis?: string;
  error_y?: { array?: number[]; arrayminus?: number[] };
};

async function figSummary(page: import("./fixtures").Page) {
  return page.evaluate(() => {
    const fig = (window as unknown as { __cummingFig?: { data: unknown[]; layout: Record<string, unknown> } })
      .__cummingFig;
    if (!fig) return null;
    const traces = fig.data as FigTrace[];
    const halves = traces.filter((t) => t.type === "violin" && t.side === "positive");
    const diamonds = traces
      .filter((t) => t.mode === "markers" && t.name !== undefined)
      .map((t) => ({
        x: t.x?.[0] ?? null,
        y: t.y?.[0] ?? null,
        yaxis: t.yaxis ?? "y",
        upTo: t.y ? t.y[0] + (t.error_y?.array?.[0] ?? Number.NaN) : null,
        downTo: t.y ? t.y[0] - (t.error_y?.arrayminus?.[0] ?? Number.NaN) : null,
      }));
    const annotations = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
    const ticktext = (fig.layout.xaxis as { ticktext?: string[] } | undefined)?.ticktext ?? [];
    return {
      halfXs: halves.map((t) => t.x?.[0] ?? null),
      halfCounts: halves.map((t) => t.y?.length ?? 0),
      halfYAxes: halves.map((t) => t.yaxis ?? "y"),
      diamonds,
      ticktext,
      note: annotations.map((a) => a.text ?? "").join("\n"),
    };
  });
}

test("Cumming shared-control panels render two seeded difference slots", async ({ page }) => {
  await page.goto("/tests/ui/cumming28.html");
  await page.getByRole("button", { name: "Draw Cumming panels" }).click();

  const chart = page.getByTestId("cumming-chart");
  await expect(chart.locator("svg.main-svg").first()).toBeVisible();
  await expect.poll(async () => (await figSummary(page))?.halfXs.length).toBe(2);

  const fig = await figSummary(page);
  expect(fig?.halfXs).toEqual([3, 4]);
  expect(fig?.halfCounts).toEqual([2000, 2000]);
  expect(fig?.ticktext).toContain("Control − Drug A");
  expect(fig?.ticktext).toContain("Control − Drug B");
  const d0 = fig?.diamonds.find((d) => d.x === 3);
  const d1 = fig?.diamonds.find((d) => d.x === 4);
  expect(d0?.y).toBe(-4);
  expect(d0?.downTo).toBeCloseTo(-6.166666666666668, 9);
  expect(d0?.upTo).toBeCloseTo(-2.333333333333332, 9);
  expect(d1?.y).toBe(-6);
  expect(d1?.downTo).toBeCloseTo(-8, 9);
  expect(d1?.upTo).toBeCloseTo(-4.166666666666666, 9);
  expect(fig?.note).toContain("Cumming panels");
  expect(fig?.note).toContain("seed 941");
});

test("paired-ratio bootstrap renders on the right log axis", async ({ page }) => {
  await page.goto("/tests/ui/cumming28.html");
  await page.getByRole("button", { name: "Draw ratio bootstrap" }).click();

  const chart = page.getByTestId("cumming-chart");
  await expect(chart.locator("svg.main-svg").first()).toBeVisible();
  await expect.poll(async () => (await figSummary(page))?.halfCounts[0]).toBe(2000);

  const fig = await figSummary(page);
  expect(fig?.halfYAxes).toEqual(["y2"]);
  const d = fig?.diamonds.find((x) => x.x === 2);
  expect(d?.y).toBeCloseTo(1.1100167352257175, 12);
  expect(d?.downTo).toBeCloseTo(0.9849876445157968, 9);
  expect(d?.upTo).toBeCloseTo(1.1947488928221968, 9);
  expect(fig?.note).toContain("resamples pairs");
});
