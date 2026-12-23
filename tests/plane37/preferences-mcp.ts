/// <reference types="node" />
// Seq 964 audit remainder + sweep161 pins: preference-key validation
// and the update-status result. `updateStatusResult` is the pure seam
// for the stale-cache branch — the executor itself gathers from the
// channel/native shell, which a Node pin cannot drive.
import { executeSetPreference, updateStatusResult } from "../../src/store/mcp-preferences";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const job = (args: Record<string, unknown>) =>
  ({ job_id: "j1", action: "set-preference", project_id: "project-1", args }) as never;

// Sweep161: prototype keys must refuse with the legal-key list, not
// resolve through Object.prototype into a spec with no `valid`.
for (const key of ["toString", "constructor", "__proto__", "hasOwnProperty"]) {
  let threw = "";
  try {
    await executeSetPreference(job({ key, value: true }));
  } catch (e) { threw = String(e); }
  check(
    `prototype preference key "${key}" refused (sweep161)`,
    threw.includes("needs a preference key") && threw.includes("pValueDigits"),
    threw,
  );
}

for (const key of [42, null, true]) {
  let threw = "";
  try {
    await executeSetPreference(job({ key, value: true }));
  } catch (e) { threw = String(e); }
  check(
    `non-string preference key ${JSON.stringify(key)} refused (sweep161)`,
    threw.includes("needs a preference key"),
    threw,
  );
}

let threw = "";
try {
  await executeSetPreference(job({ key: "pValueDigits", value: "3" }));
} catch (e) { threw = String(e); }
check("known key still validates its value", threw.includes("pValueDigits") && threw.includes("integer"), threw);

// Sweep161: a stale cached manifest is no verdict — state unknown,
// detail naming the fetch failure, stale flag, and no latest/update
// version an agent could act on, even though the cache names a much
// newer release.
const stale = updateStatusResult({
  currentVersion: "2.15.17",
  manifest: { version: "9.9.9" },
  fetchError: "Error: offline",
  stale: true,
  platform: "linux",
  downloading: null,
});
check(
  "stale cached manifest reports unknown, no verdict (sweep161)",
  stale.state === "unknown" &&
    stale.stale === true &&
    String(stale.detail).includes("stale cached manifest") &&
    String(stale.detail).includes("offline") &&
    !("updateVersion" in stale) &&
    !("latestVersion" in stale),
  JSON.stringify(stale),
);

const staleNoError = updateStatusResult({
  currentVersion: "2.15.17",
  manifest: { version: "9.9.9" },
  fetchError: null,
  stale: true,
  platform: "linux",
  downloading: null,
});
check(
  "stale cached manifest without a fetch error still reports unknown (sweep161)",
  staleNoError.state === "unknown" && staleNoError.stale === true && !("updateVersion" in staleNoError),
  JSON.stringify(staleNoError),
);

// The same manifest live DOES earn its verdict.
const live = updateStatusResult({
  currentVersion: "2.15.17",
  manifest: { version: "9.9.9" },
  fetchError: null,
  stale: false,
  platform: "linux",
  downloading: null,
});
check(
  "live manifest still reports the optional update",
  live.state === "optional" && live.latestVersion === "9.9.9" && live.updateVersion === "9.9.9" && !("stale" in live),
  JSON.stringify(live),
);

const noManifest = updateStatusResult({
  currentVersion: "2.15.17",
  manifest: null,
  fetchError: "Error: offline",
  stale: false,
  platform: "linux",
  downloading: null,
});
check(
  "no manifest reports unknown with the fetch error",
  noManifest.state === "unknown" && String(noManifest.detail).includes("offline") && !("updateVersion" in noManifest),
  JSON.stringify(noManifest),
);

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
