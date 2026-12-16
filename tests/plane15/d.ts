// Lane D (plane15) — ui/a11y/dialogs/keyboard remainder after #241.
// Low#153 (PR103 r4923845161): the picker half was fixed by merged #226
// (OPENABLE excludes binary .pzf; picker description lists the supported
// formats), but the finding's anchor — the Connected Storage description
// in cloud-settings.tsx — still promised generic "project files" with no
// format limit, and a folder holding only unsupported files read as
// "empty". FIX checks fail on base 63e5e290 and pass on head; controls
// (incl. the already-fixed Low#235 gutter route) pass on both.
// Standalone: node --import tsx tests/plane15/d.ts
import { readFileSync } from "node:fs";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

const cloudSettings = src("src/components/cloud-settings.tsx");
const remotePicker = src("src/components/remote-picker.tsx");
const gridMenu = src("src/views/tables/grid-menu.ts");
const grid = src("src/views/tables/grid.tsx");

// ── Low#153 FIX: Connected Storage copy names the supported formats ──
{
  check(
    "L153 cloud-settings description lists .hlx, .prism and .pzfx",
    cloudSettings.includes(".hlx, .prism and .pzfx open here"),
  );
  check(
    "L153 cloud-settings description sends binary .pzf to a local copy",
    cloudSettings.includes("a binary .pzf opens from a local copy"),
  );
  check(
    "L153 picker empty state distinguishes a truly empty folder",
    remotePicker.includes("entries.length === 0") &&
      remotePicker.includes('"This folder is empty."'),
  );
  check(
    "L153 picker none-openable state names the formats instead of 'empty'",
    remotePicker.includes("No .hlx, .prism or .pzfx files here") &&
      remotePicker.includes("binary .pzf files open from a local copy instead"),
  );
}

// ── Controls (pass on base and head) ──
{
  check(
    "control OPENABLE still excludes binary .pzf (the #226 half)",
    !remotePicker.includes('endsWith(".pzf")') &&
      remotePicker.includes('endsWith(".pzfx")'),
  );
  check(
    "control picker description lists only the supported formats",
    remotePicker.includes("only .hlx, .prism and .pzfx files open"),
  );
  check(
    "control cloud-settings keeps the no-surprise-upload promise",
    cloudSettings.includes("Nothing is uploaded anywhere you didn't connect."),
  );
  // Low#235 already fixed on main (sweep129): the row gutter menu carries
  // Show Row Titles, so hidden titles stay reachable at zero width.
  check(
    "control L235 gutter (zone=row) carries Show Row Titles",
    gridMenu.includes('if (zone === "row") items.push(SEPARATOR, rowTitlesItem);'),
  );
  check(
    "control L235 grid header gutter opens the row-zone menu",
    grid.includes('onContextMenu={(e) => showMenu(e, "row")}'),
  );
}

console.log(`\nplane15/d: ${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
