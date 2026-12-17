/// <reference types="node" />
// Round 19 Lane F pins (plane19/cr-ui-bridge) — ui/a11y/dialogs/bridge/
// livecode OPEN rows re-verified on origin/main 83f3fc1e (2.6.4) this lane.
//
// FIXED here (FAIL on base 83f3fc1e, PASS on head):
//  - Low#151b (dialogs): Save-As-Method promised instructions "show when
//    the file is opened", but Apply Method only ever showed the applied-
//    items report (extractMethod dropped the template envelope), so a
//    method author's instructions never reached the applier. The note
//    (instructions, else description — open-notice precedence) now rides
//    the apply report, and the dialog copy says so for methods.
//  - Hunt (dialogs/focus): Dialog unmount cleanup restored focus only
//    when the captured invoker was still connected; an invoker unmounted
//    while the dialog stayed open dropped focus to <body>. Cleanup now
//    falls back through firstConnected to the last outside control.
//
// CONTROLS (pass on base and head — production already correct):
//  - Low#64 (bridge/livecode): host listener provenance is correct in
//    production (isolation-view.tsx rejects event.source !== own frame).
//    The 2.6.4 wiring did NOT land the behavioural host pin (1c00b15d
//    applied only Low#18/#88/#91 Atlas patches to checks.ts; the vm
//    deliverInit test in checks.ts predates 2.6.4 and covers frame-init
//    dedupe, not call provenance), so the row stays Atlas checks.ts
//    wiring (shared checks.ts is never edited by this lane). §E adds the
//    missing frame-side behavioural half: the real frame script ignores
//    init from a non-parent source, executes init from the parent.
//    R18 §I1 (plane18/f.ts, #292) remains the host-side source pin.
//
// VERDICTS — already fixed on main, cited not re-fixed (each verified
// against current code at 83f3fc1e this lane):
//  - Low#54 TIFF→PNG check: fixed by R18 Lane C, #290 (linked-panel-image).
//  - #261 host-fetch header-token guard + dialog-gate pins: MERGED.
//  - #274 host-fetch header-spelling bypass strip: MERGED in 2.6.4
//    (a24f90ef). Redirect-spelling beyond #261/#274: probed exhausted
//    R18; host-fetch.ts is under active claim by sweep-133 #298 — untouched.
//  - Med#31 redirect transport: CLOSE-main via merged #240.
//  - Med#45/#46 convert/consent copy: CLOSE-main via merged #263.
//  - Low#131 dialog StrictMode invoker, Low#136/#137 separator aria +
//    orthogonal arrows, Low#162 launch-checks copy: CLOSE-main via #232.
//  - Low#145 welcome-dialog secondary text: CLOSE-main via #226.
//  - Low#147 autosave close-prompt text: CLOSE-main via #219.
//  - Low#151a template precedence copy + open notice: on main
//    ("instructions take precedence"; app-shell instructions ?? description).
//  - Low#152 ChatGPT loopback-replace step: on main (consent panel text).
//  - Low#154 crash-report path qualifier: on main (relative retained,
//    absolute scrubbed wording matches the scrubber contract).
//  - Low#155 feedback last-published-project wording: on main.
//  - Low#156 send-feedback report-type disclosure: on main.
//  - Low#56-60 isolation sizing, Low#69 live-permissions order:
//    CLOSE-on-merge via #240; #240 is MERGED, so closed.
//  - Low#226-230 native fallback menu: claimed by sweep-133 #298
//    (native.ts in its diff) — untouched here.
//  - Low#157/#158/#161, Low#53, convert-sheet hunt: claimed by R18
//    Lane F #292 (version/updates/updater/convert files) — untouched.
//  - Low#207 ipc-guard aliases: HELD (code only on held #132) — untouched.
//
// Pure-helper pins per the #282 pattern: the apply-report path
// (extractMethod/formatMethodReport) is pure lib code executed directly;
// the dialog cleanup effect needs a live modal DOM, so its predicate
// (firstConnected) is exercised behaviourally with fakes and only the
// cleanup wiring is source-asserted. Standalone:
// `node --import tsx tests/plane19/f.ts`.
import { ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  extractMethod,
  formatMethodReport,
  type TemplateInfo,
} from "../../src/lib/template";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import { firstConnected } from "../../src/ui/dialog";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ── §A Low#151b: extractMethod carries the template note ─────────────────
{
  const payload = (template?: TemplateInfo): ProjectFilePayload =>
    ({
      rootOrder: ["t1"],
      nodes: {
        t1: { id: "t1", type: "table", name: "Data", tableType: "xy", parentId: "root" },
      },
      childOrder: { t1: [] },
      ...(template ? { template } : {}),
    }) as unknown as ProjectFilePayload;

  const both = extractMethod(
    payload({ kind: "method", instructions: "Do X first.", description: "About this method." }),
  );
  check("A1 extractMethod carries instructions over description", both?.templateNote === "Do X first.");

  const descOnly = extractMethod(payload({ kind: "method", description: "About this method." }));
  check("A2 extractMethod falls back to description", descOnly?.templateNote === "About this method.");

  const none = extractMethod(payload({ kind: "method" }));
  check("A3 extractMethod omits the note when the file carries none", none !== null && none.templateNote === undefined);

  const plain = extractMethod(payload(undefined));
  check("A4 extractMethod omits the note for a plain project", plain !== null && plain.templateNote === undefined);
}

// ── §B Low#151b: the apply report shows the note ─────────────────────────
{
  const withNote = formatMethodReport({
    methodName: "My Method",
    tableName: "Data",
    appliedAnalyses: [{ name: "t test" }],
    appliedGraphs: [],
    skipped: [],
    templateNote: "Do X first.",
  });
  check(
    "B1 apply report shows the method note before the applied list",
    withNote.startsWith("Method note: Do X first.\n\nApplied 1 analysis"),
    JSON.stringify(withNote.slice(0, 80)),
  );

  const withoutNote = formatMethodReport({
    methodName: "My Method",
    tableName: "Data",
    appliedAnalyses: [{ name: "t test" }],
    appliedGraphs: [],
    skipped: [],
  });
  check(
    "B2 apply report is unchanged when the method carries no note",
    withoutNote.startsWith("Applied 1 analysis") && !withoutNote.includes("Method note:"),
  );
}

// ── §C Low#151b: dialog copy no longer overpromises for methods ──────────
{
  const dialog = src("src/components/template-dialog.tsx");
  check(
    "C1 dialog description names the applied report for methods",
    dialog.includes("a method shows its note in the applied report instead"),
  );
  check(
    "C2 instructions hint branches for the method kind",
    dialog.includes('kind === "method"') && dialog.includes("or in its applied report"),
  );
}

// ── §D Hunt (dialog focus): unmount restore falls back when disconnected ─
{
  const disconnected = { isConnected: false } as unknown as Element;
  const connected = { isConnected: true } as unknown as Element;
  check(
    "D1 firstConnected skips a disconnected invoker (control)",
    firstConnected([disconnected, connected], (el) => el.isConnected) === connected,
  );
  check(
    "D2 firstConnected returns null when every candidate is disconnected (control)",
    firstConnected([disconnected, null], (el) => el.isConnected) === null,
  );
  const dialogTsx = src("src/ui/dialog.tsx");
  check(
    "D3 unmount cleanup falls back to the last outside control",
    /firstConnected\(\[invokerRef\.current, lastOutsideFocus\]/.test(dialogTsx),
  );
}

// ── §E Low#64 control: real frame script enforces init provenance ────────
{
  const frameJs = src("public/plugin-isolation.js");
  const toParent: unknown[] = [];
  let handler: ((event: { source: unknown; data: Record<string, unknown> }) => void) | null = null;
  const sandbox: Record<string, unknown> = { console };
  sandbox.window = sandbox;
  const parent = { postMessage: (msg: unknown) => void toParent.push(msg) };
  sandbox.parent = parent;
  sandbox.addEventListener = (
    _type: string,
    fn: (event: { source: unknown; data: Record<string, unknown> }) => void,
  ) => {
    handler = fn;
  };
  vm.createContext(sandbox);
  vm.runInContext(frameJs, sandbox);
  ok(handler !== null, "frame script registers its message listener");
  const deliver = handler as (event: { source: unknown; data: Record<string, unknown> }) => void;
  const init = (marker: string) => ({
    type: "titer-plugin-init",
    pluginId: "example.plugin",
    source: `globalThis.__ran = (globalThis.__ran || []); globalThis.__ran.push('${marker}');`,
    commands: [],
  });
  deliver({ source: { stranger: true }, data: init("STRANGER") });
  deliver({ source: parent, data: init("PARENT") });
  const ran = [...(vm.runInContext("globalThis.__ran || []", sandbox) as string[])];
  check(
    "E1 frame script executes parent init and ignores stranger init (control)",
    JSON.stringify(ran) === JSON.stringify(["PARENT"]),
    JSON.stringify(ran),
  );
  check(
    "E2 frame script announced ready (control)",
    toParent.some((m) => (m as { type?: string }).type === "titer-plugin-ready"),
  );
}

console.log(`\nplane19/f: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
