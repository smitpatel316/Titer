/// <reference types="node" />
// M7-4 regression suite: citation generator matches CITATION.cff, package.json,
// and pinned R/webR versions across APA, Nature, BibTeX, and RIS.
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatCitation, TITER_DOI, TITER_LICENSE } from "../src/lib/citation";
import { R_VERSION, WEBR_VERSION } from "../src/stats/webr";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const pkg = JSON.parse(readFileSync(`${ROOT}package.json`, "utf8")) as { version: string };
const cff = readFileSync(`${ROOT}CITATION.cff`, "utf8");

let checks = 0;
let failures = 0;
const check = (name: string, fn: () => void) => {
  checks++;
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

check("DOI and license match CITATION.cff", () => {
  ok(cff.includes(`doi: ${TITER_DOI}`), `CITATION.cff missing doi: ${TITER_DOI}`);
  ok(cff.includes(`license: ${TITER_LICENSE}`), `CITATION.cff missing license: ${TITER_LICENSE}`);
  ok(cff.includes(`version: ${pkg.version}`), `CITATION.cff missing version: ${pkg.version}`);
});

check("BibTeX format includes version, DOI, R/webR, balanced braces", () => {
  const bib = formatCitation("bibtex");
  ok(bib.startsWith(`@software{titer_${pkg.version.replace(/[^a-zA-Z0-9]+/g, "_")},`));
  ok(bib.includes(`version   = {${pkg.version}}`));
  ok(bib.includes(`doi       = {${TITER_DOI}}`));
  ok(bib.includes(`R ${R_VERSION} via webR ${WEBR_VERSION}`));
  const opens = (bib.match(/\{/g) ?? []).length;
  const closes = (bib.match(/\}/g) ?? []).length;
  strictEqual(opens, closes, "BibTeX braces must balance");
});

check("RIS format starts with TY  - COMP and ends with ER  -", () => {
  const ris = formatCitation("ris");
  ok(ris.startsWith("TY  - COMP\n"));
  ok(ris.endsWith("\nER  -"));
  ok(ris.includes(`VL  - ${pkg.version}`));
  ok(ris.includes(`DO  - ${TITER_DOI}`));
});

check("APA and Nature formats include version, DOI, and R engine", () => {
  const apa = formatCitation("apa");
  ok(apa.includes(`(Version ${pkg.version})`));
  ok(apa.includes(`https://doi.org/${TITER_DOI}`));
  const nat = formatCitation("nature");
  ok(nat.includes(`Titer v${pkg.version}`));
  ok(nat.includes(`doi:${TITER_DOI}`));
  ok(nat.includes(`R v${R_VERSION}`));
});

check("Custom override strips leading v cleanly", () => {
  const apa = formatCitation("apa", { version: "v9.9.9", rVersion: "v4.7.0", year: 2027 });
  ok(apa.includes("(2027)"));
  ok(apa.includes("(Version 9.9.9)"));
  const nat = formatCitation("nature", { version: "v9.9.9", rVersion: "v4.7.0" });
  ok(nat.includes("Titer v9.9.9"));
  ok(nat.includes("R v4.7.0"));
});

check("docs/migrating-from-prism.md exists and documents key steps", () => {
  const guide = readFileSync(`${ROOT}docs/migrating-from-prism.md`, "utf8");
  ok(guide.includes("Convert Imported Nested Table"));
  ok(guide.includes("validation.html"));
  ok(guide.includes(TITER_DOI));
  ok(guide.includes("REML"));
});


check("sweep173 C9: year derives from the current date; overrides are escaped", () => {
  const year = new Date().getFullYear();
  ok(formatCitation("apa").includes(`(${year})`));
  ok(formatCitation("apa", { year: Number.NaN }).includes(`(${year})`));
  const bib = formatCitation("bibtex", { version: "1.0}evil\\n@misc{x", rVersion: "4.4\nPY  - 1900" });
  ok(!bib.includes("}evil"), "brace in override must not break BibTeX");
  const ris = formatCitation("ris", { version: "1.0\nPY  - 1900" });
  strictEqual((ris.match(/^PY  - /gm) ?? []).length, 1);
});

check("sweep175 E1: cleanVersion strips controls/braces/backslash, exact output", () => {
  // Overrides are mangled by nothing else: digits/dots/letters survive,
  // C0 controls, DEL, braces and backslashes are removed (not negated).
  strictEqual(
    formatCitation("apa", { version: "v1.2.3\u0000\u001f\u007f{}\\x", year: 2026 }),
    "Patel, S. (2026). Titer (Version 1.2.3x) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24569160",
  );
  strictEqual(
    formatCitation("nature", { version: "2.0\u0007.1", rVersion: "4.4\u001b[31m", webrVersion: "0.5\\.0" }),
    "Statistical analyses and graphs were generated using Titer v2.0.1 (https://titer.smitpatel.net; doi:10.5281/zenodo.24569160), backed by R v4.4[31m (webR v0.5.0).",
  );
  // An override that is only stripped characters falls back, exactly.
  ok(formatCitation("apa", { version: "\u0000\u001f\u007f{}\\", year: 2026 })
    .includes(`(Version ${pkg.version})`));
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
