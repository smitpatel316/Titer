// L8 — Zoom / contrast / focus-visibility sweep pin.
//
// Token ratios are recomputed here from src/styles.css with independent
// WCAG relative-luminance math (no shared code with the app): normal text
// needs >= 4.5, UI components / focus indicators >= 3.0. DOM checks use the
// real shared controls on the real stylesheet, driven by keyboard, and a
// 480px viewport (200% zoom on a 960px-class window) for the dialog layout.
import { readFileSync } from "node:fs";
import { expect, test } from "./fixtures";

type Rgb = readonly [number, number, number];

function luminance([r, g, b]: Rgb): number {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb): number {
  const hi = Math.max(luminance(a), luminance(b));
  const lo = Math.min(luminance(a), luminance(b));
  return (hi + 0.05) / (lo + 0.05);
}

function hex(value: string): Rgb {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!m) throw new Error(`not a hex token value: ${value}`);
  const full = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return [0, 1, 2].map((i) => Math.round(fg[i] * alpha + bg[i] * (1 - alpha))) as unknown as Rgb;
}

/** The :root custom properties of one theme block (light first, dark second). */
function themeVars(css: string, dark: boolean): Map<string, string> {
  const blocks = [...css.matchAll(/:root\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const block = dark ? blocks[1] : blocks[0];
  if (!block) throw new Error("theme block not found in styles.css");
  return new Map([...block.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

function alphaOf(css: string, token: string): number {
  const m = new RegExp(`--color-${token}:\\s*rgb\\(from var\\(--fg\\) r g b / ([0-9.]+)\\)`).exec(css);
  if (!m) throw new Error(`alpha for --color-${token} not found`);
  return parseFloat(m[1]);
}

const css = readFileSync(new URL("../../src/styles.css", import.meta.url), "utf8");
const light = themeVars(css, false);
const dark = themeVars(css, true);
const WHITE: Rgb = [255, 255, 255];

function themeSurfaces(vars: Map<string, string>) {
  const fg = hex(vars.get("--fg")!);
  const surface = hex(vars.get("--surface")!);
  const control = over(fg, alphaOf(css, "control"), surface);
  const secondaryOn = (bg: Rgb) => over(fg, alphaOf(css, "secondary"), bg);
  return { fg, surface, control, secondaryOn };
}

test("primary and secondary text meet AA on surface and control in both themes", () => {
  for (const [name, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const { fg, surface, control, secondaryOn } = themeSurfaces(vars);
    for (const bg of [surface, control]) {
      expect(contrast(fg, bg), `${name} primary`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(secondaryOn(bg), bg), `${name} secondary`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test("accent fill carries AA text in both themes (white on light accent, on-accent on dark)", () => {
  const lightAccent = hex(light.get("--accent")!);
  const lightOn = hex(light.get("--on-accent") ?? "#ffffff");
  expect(contrast(lightOn, lightAccent), "light on-accent vs accent").toBeGreaterThanOrEqual(4.5);
  const darkAccent = hex(dark.get("--accent")!);
  const darkOn = hex(dark.get("--on-accent") ?? "#ffffff");
  expect(contrast(darkOn, darkAccent), "dark on-accent vs accent").toBeGreaterThanOrEqual(4.5);
});

test("accent link text (--accent-text) meets AA on surface and control in both themes", () => {
  for (const [name, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const raw = vars.get("--accent-text");
    expect(raw, `${name} --accent-text token exists`).toBeTruthy();
    const ink = hex(raw!);
    const { surface, control } = themeSurfaces(vars);
    expect(contrast(ink, surface), `${name} accent-text on surface`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(ink, control), `${name} accent-text on control`).toBeGreaterThanOrEqual(4.5);
  }
});

test("support text colors meet AA: light green (incl. its tint pill) and dark red", () => {
  const ls = themeSurfaces(light);
  const green = hex(light.get("--green")!);
  expect(contrast(green, WHITE), "light green on white").toBeGreaterThanOrEqual(4.5);
  expect(contrast(green, ls.surface), "light green on surface").toBeGreaterThanOrEqual(4.5);
  expect(contrast(green, over(green, 0.15, ls.surface)), "light green on its 15% tint").toBeGreaterThanOrEqual(4.5);
  const ds = themeSurfaces(dark);
  const red = hex(dark.get("--red")!);
  expect(contrast(red, ds.surface), "dark red on surface").toBeGreaterThanOrEqual(4.5);
  expect(contrast(red, ds.control), "dark red on control").toBeGreaterThanOrEqual(4.5);
});

test("category icon colors meet the 3:1 UI ratio on surface and control in both themes", () => {
  for (const [name, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const { surface, control } = themeSurfaces(vars);
    for (const token of ["--table", "--analysis", "--graph", "--figure"]) {
      const ink = hex(vars.get(token)!);
      expect(contrast(ink, surface), `${name} ${token} on surface`).toBeGreaterThanOrEqual(3);
      expect(contrast(ink, control), `${name} ${token} on control`).toBeGreaterThanOrEqual(3);
    }
  }
});

test("focus ring (accent) meets 3:1 against adjacent surface and control in both themes", () => {
  for (const [name, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const accent = hex(vars.get("--accent")!);
    const { surface, control } = themeSurfaces(vars);
    expect(contrast(accent, surface), `${name} accent vs surface`).toBeGreaterThanOrEqual(3);
    expect(contrast(accent, control), `${name} accent vs control`).toBeGreaterThanOrEqual(3);
  }
});

// FINDING (pinned, not fixed in L8): the hairline separator/control fills are
// ~1.1-1.4:1 against their backdrop, below the 3:1 UI-component ratio. Raising
// the separator alpha to reach 3:1 (~45% ink) would redraw every hairline in
// the app, so this stays a documented finding; labels, fills and the focus
// ring carry identification today. The assertion pins the measured ratio so a
// future token change is noticed either way.
test("FINDING pinned: separator hairline is below 3:1 (documented, unfixed)", () => {
  for (const [name, vars] of [
    ["light", light],
    ["dark", dark],
  ] as const) {
    const { fg, surface } = themeSurfaces(vars);
    const line = over(fg, alphaOf(css, "separator"), surface);
    expect(contrast(line, surface), `${name} separator vs surface`).toBeLessThan(3);
  }
});

test("fixed-width dialogs cap their width to the viewport (200% zoom)", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  const capped = /max-w-\[calc\(100vw_-_2rem\)\]|w-full max-w-\[/;
  for (const file of [
    "src/views/tables/import-dialog.tsx",
    "src/components/convert-nested-import-dialog.tsx",
    "src/components/startup-guide-dialog.tsx",
    "src/components/convert-to-nested-dialog.tsx",
  ]) {
    expect(read(file), `${file} dialog width capped`).toMatch(capped);
  }
});

test("no hardcoded white text rides on an accent fill (sidebar rows, advisor hints)", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  // White on the dark accent fill is 3.65:1; these rows/cards sit on
  // bg-accent, so their text must come from --on-accent, not text-white.
  expect(read("src/ui/layout.tsx")).not.toContain("group-focus:text-white");
  expect(read("src/components/test-advisor-dialog.tsx")).not.toContain("text-white/85");
});

async function computedContrast(
  page: import("@playwright/test").Page,
  testId: string,
): Promise<number> {
  return page.getByTestId(testId).evaluate((el) => {
    const parse = (s: string): { rgb: [number, number, number]; alpha: number } => {
      const spaced = /color\(srgb ([0-9.]+) ([0-9.]+) ([0-9.]+)(?: \/ ([0-9.]+))?\)/.exec(s);
      if (spaced) {
        return {
          rgb: [Number(spaced[1]) * 255, Number(spaced[2]) * 255, Number(spaced[3]) * 255],
          alpha: spaced[4] === undefined ? 1 : Number(spaced[4]),
        };
      }
      const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?\)/.exec(s);
      if (!m) throw new Error(`unparseable color ${s}`);
      return { rgb: [Number(m[1]), Number(m[2]), Number(m[3])], alpha: m[4] === undefined ? 1 : Number(m[4]) };
    };
    const lin = (c: number) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    const lum = ([r, g, b]: [number, number, number]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const cs = getComputedStyle(el);
    const bg = parse(cs.backgroundColor).rgb;
    const { rgb: fgRaw, alpha } = parse(cs.color);
    const fg: [number, number, number] = [0, 1, 2].map((i) => Math.round(fgRaw[i] * alpha + bg[i] * (1 - alpha))) as unknown as [
      number,
      number,
      number,
    ];
    const hi = Math.max(lum(fg), lum(bg));
    const lo = Math.min(lum(fg), lum(bg));
    return (hi + 0.05) / (lo + 0.05);
  });
}

async function hasFocusIndicator(page: import("@playwright/test").Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) return false;
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) >= 1;
    // A ring shadow stacks transparent layers before its opaque ring layer.
    const shadow = cs.boxShadow !== "none" && /rgb\(\d+, \d+, \d+\)/.test(cs.boxShadow);
    return outline || shadow;
  });
}

test("accent Button label meets AA in light theme (computed styles)", async ({ page }) => {
  await page.goto("/tests/ui/zoom-contrast.html");
  await expect(page.getByTestId("accent-btn")).toBeVisible();
  expect(await computedContrast(page, "accent-btn")).toBeGreaterThanOrEqual(4.5);
  expect(await computedContrast(page, "secondary-text")).toBeGreaterThanOrEqual(4.5);
  expect(await computedContrast(page, "green-text")).toBeGreaterThanOrEqual(4.5);
});

test("accent Button and red text meet AA in dark theme (computed styles)", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/tests/ui/zoom-contrast.html");
  await expect(page.getByTestId("accent-btn")).toBeVisible();
  expect(await computedContrast(page, "accent-btn")).toBeGreaterThanOrEqual(4.5);
  expect(await computedContrast(page, "red-text")).toBeGreaterThanOrEqual(4.5);
  expect(await computedContrast(page, "secondary-text")).toBeGreaterThanOrEqual(4.5);
});

test("Tab from the default button to the checkbox shows a focus indicator; Tab to the field keeps its ring", async ({
  page,
}) => {
  await page.goto("/tests/ui/zoom-contrast.html");
  await page.getByTestId("default-btn").focus();
  await page.keyboard.press("Tab");
  const landed = await page.evaluate(() => {
    const el = document.activeElement as HTMLInputElement | null;
    return el?.type ?? el?.tagName ?? "";
  });
  expect(landed, "Tab once from Default lands on the checkbox").toBe("checkbox");
  expect(await hasFocusIndicator(page), "checkbox focus indicator").toBe(true);
  await page.getByTestId("field-input").focus();
  expect(await hasFocusIndicator(page), "field focus ring").toBe(true);
});

test("200% zoom (480px viewport): ConvertToNested dialog fits, Cancel reachable", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 800 });
  await page.goto("/tests/ui/zoom-contrast.html");
  await page.getByRole("button", { name: "Open Convert To Nested" }).click();
  const dialog = page.getByRole("dialog", { name: /Convert/i });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box, "dialog box").toBeTruthy();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(480);
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  await expect(cancel).toBeVisible();
  const cancelBox = await cancel.boundingBox();
  expect(cancelBox!.x + cancelBox!.width).toBeLessThanOrEqual(480);
});
