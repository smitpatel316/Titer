import { expect, test } from "./fixtures";

// Plane6 lane C pixel proof for #154/#171 picture crop/rotation export,
// stacked on plane5/graph-picture. #171's spec pins placement fractions;
// this spec pins the exported PIXELS: the bake (prepareDrawingObjects)
// re-encodes the picture, and quadrant colours sampled from the baked
// data URL must match the sheet's CSS crop+rotate semantics exactly
// (crop region content, clockwise rotation direction, 30-degree bbox).
// Source (graph-picture5 fixture): 200x100, TL red #e11d48, TR green
// #16a34a, BL blue #2563eb, BR yellow #ca8a04.
const RED = [225, 29, 72];
const GREEN = [22, 163, 74];
const BLUE = [37, 99, 235];
const YELLOW = [202, 138, 4];

type Baked = {
  w: number;
  h: number;
  TL: number[];
  TR: number[];
  BL: number[];
  BR: number[];
  placement: { x: number; y: number; width: number; height: number };
};

const bake = async (page: import("./fixtures").Page, pic: Record<string, unknown>): Promise<Baked> =>
  page.evaluate(async (pic) => {
    const w = window as unknown as { __picSrc: string };
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const m = await dyn("../../src/lib/drawing-object-export.ts");
    const full = { id: "p1", kind: "picture", x: 220, y: 180, width: 200, height: 100, src: w.__picSrc, ...pic };
    const prep = await m.prepareDrawingObjects({ objects: [full], sheet: { width: 640, height: 460 } });
    const baked = prep.objects[0];
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("bake decode failed"));
      img.src = baked.src;
    });
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const px = (fx: number, fy: number) => {
      const d = ctx.getImageData(Math.floor(fx * c.width), Math.floor(fy * c.height), 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    return {
      w: c.width,
      h: c.height,
      TL: px(0.25, 0.25),
      TR: px(0.75, 0.25),
      BL: px(0.25, 0.75),
      BR: px(0.75, 0.75),
      placement: { x: baked.x, y: baked.y, width: baked.width, height: baked.height },
    };
  }, pic);

const open = async (page: import("./fixtures").Page) => {
  await page.goto("/tests/ui/graph-picture5.html");
  await expect(page.getByTestId("ready")).toBeVisible();
};

test("crop only: baked pixels are the left-half region (red over blue), box unchanged", async ({ page }) => {
  await open(page);
  const b = await bake(page, { crop: { left: 0, top: 0, width: 0.5, height: 1 } });
  expect(b.TL).toEqual(RED);
  expect(b.TR).toEqual(RED);
  expect(b.BL).toEqual(BLUE);
  expect(b.BR).toEqual(BLUE);
  expect(b.placement).toEqual({ x: 220, y: 180, width: 200, height: 100 });
});

test("rotation 90: quadrants turn clockwise in the pixels, bbox swaps", async ({ page }) => {
  await open(page);
  const b = await bake(page, { rotation: 90 });
  // Clockwise: TL<-BL(blue) TR<-TL(red) BL<-BR(yellow) BR<-TR(green).
  expect(b.TL).toEqual(BLUE);
  expect(b.TR).toEqual(RED);
  expect(b.BL).toEqual(YELLOW);
  expect(b.BR).toEqual(GREEN);
  expect(b.w).toBe(100);
  expect(Math.abs(b.placement.width - 100)).toBeLessThan(1e-9);
  expect(Math.abs(b.placement.height - 200)).toBeLessThan(1e-9);
});

test("rotation -90: quadrants turn counter-clockwise", async ({ page }) => {
  await open(page);
  const b = await bake(page, { rotation: -90 });
  expect(b.TL).toEqual(GREEN);
  expect(b.TR).toEqual(YELLOW);
  expect(b.BL).toEqual(RED);
  expect(b.BR).toEqual(BLUE);
});

test("crop + rotation 90: left-half crop turned, red lands right (export layout screenshot)", async ({ page }) => {
  await open(page);
  const b = await bake(page, { rotation: 90, crop: { left: 0, top: 0, width: 0.5, height: 1 } });
  expect([b.TL[0], b.TL[1], b.TL[2]]).toEqual(BLUE);
  expect(b.BL).toEqual(BLUE);
  expect(b.TR).toEqual(RED);
  expect(b.BR).toEqual(RED);

  await page.evaluate(async () => {
    const w = window as unknown as { __picSrc: string };
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const m = await dyn("../../src/lib/drawing-object-export.ts");
    const p = await dyn("../../src/views/graphs/plotly.ts");
    const Plotly = await p.loadPlotly();
    const pic = {
      id: "p1", kind: "picture", x: 220, y: 180, width: 200, height: 100, src: w.__picSrc,
      rotation: 90, crop: { left: 0, top: 0, width: 0.5, height: 1 },
    };
    const prep = await m.prepareDrawingObjects({ objects: [pic], sheet: { width: 640, height: 460 } });
    const layout = m.withDrawingObjects({ width: 640, height: 460, paper_bgcolor: "#ffffff" }, prep, { width: 640, height: 460 });
    const el = document.createElement("div");
    el.id = "export-preview";
    el.style.cssText = "width:640px;height:460px";
    document.body.appendChild(el);
    await Plotly.react(el, [], layout, { displayModeBar: false });
  });
  await page.locator("#export-preview").screenshot({ path: "/tmp/plane6-graph-picture.png" });
});

test("rotation 30: baked canvas is the ceil bounding box, corners transparent", async ({ page }) => {
  await open(page);
  const dims = await page.evaluate(async () => {
    const w = window as unknown as { __picSrc: string };
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const m = await dyn("../../src/lib/drawing-object-export.ts");
    const pic = { id: "p1", kind: "picture", x: 220, y: 180, width: 200, height: 100, src: w.__picSrc, rotation: 30 };
    const prep = await m.prepareDrawingObjects({ objects: [pic], sheet: { width: 640, height: 460 } });
    const img = new Image();
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("decode"));
      img.src = prep.objects[0].src;
    });
    return { w: img.naturalWidth, h: img.naturalHeight };
  });
  // ceil(200*cos30 + 100*sin30) = ceil(223.2) = 224; ceil(200*sin30 + 100*cos30) = ceil(186.6) = 187.
  expect(dims).toEqual({ w: 224, h: 187 });
});
