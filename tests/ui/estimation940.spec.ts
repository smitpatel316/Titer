import { expect, test } from "./fixtures";

// Seq 940: the Gardner-Altman bootstrap panel renders headlessly for a
// two-group difference and for a paired difference — the Plotly figure
// carries a positive-side half-violin at the difference slot, a diamond
// whose whiskers reach the seeded BCa endpoints, and an on-canvas note
// naming Hedges' g (and Cliff's delta when unpaired).

type FigTrace = {
  type?: string;
  mode?: string;
  x?: number[];
  y?: number[];
  side?: string;
  text?: string[];
  error_y?: { array?: number[]; arrayminus?: number[] };
};

async function figSummary(page: import("./fixtures").Page) {
  return page.evaluate(() => {
    const fig = (window as unknown as { __estimationFig?: { data: unknown[]; layout: Record<string, unknown> } })
      .__estimationFig;
    if (!fig) return null;
    const traces = fig.data as FigTrace[];
    const half = traces.find((t) => t.type === "violin" && t.side === "positive");
    const diamond = traces.find((t) => t.mode === "markers" && t.x?.[0] === 2);
    const annotations = (fig.layout.annotations as { text?: string }[] | undefined) ?? [];
    return {
      halfCount: half?.y?.length ?? 0,
      halfX: half ? [...new Set(half.x ?? [])] : [],
      diamondY: diamond?.y?.[0] ?? null,
      upTo: diamond && diamond.y ? diamond.y[0] + (diamond.error_y?.array?.[0] ?? Number.NaN) : null,
      downTo: diamond && diamond.y ? diamond.y[0] - (diamond.error_y?.arrayminus?.[0] ?? Number.NaN) : null,
      note: annotations.map((a) => a.text ?? "").join("\n"),
    };
  });
}

test("two-group Gardner-Altman panel renders its BCa half-violin and CI", async ({ page }) => {
  await page.goto("/tests/ui/estimation940.html");
  await page.getByRole("button", { name: "Draw two-group GA" }).click();

  const chart = page.getByTestId("estimation-chart");
  await expect(chart.locator("svg.main-svg").first()).toBeVisible();
  await expect.poll(async () => (await figSummary(page))?.halfCount).toBe(2000);

  const fig = await figSummary(page);
  expect(fig?.halfX).toEqual([2]);
  expect(fig?.diamondY).toBe(-4);
  // Seeded BCa endpoints (seed 940, 2000 reps), pinned in tests/plane26/estimation940.ts.
  expect(fig?.downTo).toBeCloseTo(-6.166666666666668, 9);
  expect(fig?.upTo).toBeCloseTo(-2.333333333333332, 9);
  expect(fig?.note).toContain("Hedges' g");
  expect(fig?.note).toContain("Cliff's δ");
  expect(fig?.note).toContain("seed 940");
});

test("paired Gardner-Altman panel resamples pairs and renders its BCa CI", async ({ page }) => {
  await page.goto("/tests/ui/estimation940.html");
  await page.getByRole("button", { name: "Draw paired GA" }).click();

  const chart = page.getByTestId("estimation-chart");
  await expect(chart.locator("svg.main-svg").first()).toBeVisible();
  await expect.poll(async () => (await figSummary(page))?.halfCount).toBe(2000);

  const fig = await figSummary(page);
  expect(fig?.halfX).toEqual([2]);
  expect(fig?.diamondY).toBe(1.2);
  // Seeded paired BCa endpoints (seed 940, 2000 reps).
  expect(fig?.downTo).toBeCloseTo(-0.2, 9);
  expect(fig?.upTo).toBeCloseTo(2, 9);
  expect(fig?.note).toContain("Hedges' g");
  expect(fig?.note).not.toContain("Cliff's δ");
});
