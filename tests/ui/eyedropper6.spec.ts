import { expect, test } from "./fixtures";

// Plane6 lane C visual proof for #143's eyedropper (seq 320), stacked on
// plane2/graph-text-legend. The platform picker itself cannot be driven
// in headless Chromium (it needs a human gesture at OS level), so the
// present path installs a MOCK window.EyeDropper — disclosed — and then
// drives the real menu built by style-menus.chooseSwatch: item present,
// click runs the real pick action, and the picked hex must reach the
// swatch callback verbatim. Absent path deletes any native EyeDropper:
// the menu must omit the item. Cancel/invalid answer as no pick.
const openMenu = async (page: import("./fixtures").Page, mode: "present" | "absent" | "cancel" | "invalid") => {
  await page.evaluate(async (mode) => {
    const w = window as unknown as {
      EyeDropper?: unknown;
      __picked?: string[];
      __openMenu?: () => void;
    };
    if (mode === "absent") delete w.EyeDropper;
    else if (mode === "present") w.EyeDropper = class { async open() { return { sRGBHex: "#12a34a" }; } };
    else if (mode === "cancel") w.EyeDropper = class { async open() { throw new Error("cancelled"); } };
    else w.EyeDropper = class { async open() { return { sRGBHex: "red" }; } };
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const menus = await dyn("../../src/views/graphs/style-menus.ts");
    const pals = await dyn("../../src/lib/palettes.ts");
    w.__picked = [];
    w.__openMenu = () =>
      menus.chooseSwatch(pals.PALETTES[0], "#000000", (c: string) => w.__picked!.push(c));
  }, mode);
  // popupMenu's promise resolves only when the menu closes — do not return it.
  await page.evaluate(() => {
    (window as unknown as { __openMenu: () => void }).__openMenu();
  });
  await page.waitForTimeout(500);
};
const picked = (page: import("./fixtures").Page) =>
  page.evaluate(() => (window as unknown as { __picked: string[] }).__picked);
const item = (page: import("./fixtures").Page) => page.getByRole("menuitem", { name: /Pick Color from Screen/ });

test("eyedropper present (mocked picker): menu offers the pick and applies its hex", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 750 });
  await page.goto("/tests/ui/graph-text2.html");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
  await openMenu(page, "present");
  await expect(item(page)).toBeVisible();
  await page.screenshot({ path: "/tmp/plane6-eyedropper-present.png" });
  await item(page).click();
  await page.waitForTimeout(500);
  expect(await picked(page)).toEqual(["#12a34a"]);
});

test("eyedropper absent: no EyeDropper, no menu item, pick is null", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 750 });
  await page.goto("/tests/ui/graph-text2.html");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
  await openMenu(page, "absent");
  await expect(item(page)).toHaveCount(0);
  await page.screenshot({ path: "/tmp/plane6-eyedropper-absent.png" });
  const direct = await page.evaluate(async () => {
    const dyn = (s: string) => import(/* @vite-ignore */ s);
    const eye = await dyn("../../src/lib/eyedropper.ts");
    return { supported: eye.eyeDropperSupported(), pick: await eye.pickScreenColor() };
  });
  expect(direct).toEqual({ supported: false, pick: null });
  await page.keyboard.press("Escape");
});

test("eyedropper cancel and invalid answer apply nothing", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 750 });
  await page.goto("/tests/ui/graph-text2.html");
  await expect(page.locator(".js-plotly-plot svg.main-svg").first()).toBeVisible();
  await openMenu(page, "cancel");
  await expect(item(page)).toBeVisible();
  await item(page).click();
  await page.waitForTimeout(500);
  expect(await picked(page)).toEqual([]);
  await page.keyboard.press("Escape");

  await openMenu(page, "invalid");
  await expect(item(page)).toBeVisible();
  await item(page).click();
  await page.waitForTimeout(500);
  expect(await picked(page)).toEqual([]);
  await page.keyboard.press("Escape");
});
