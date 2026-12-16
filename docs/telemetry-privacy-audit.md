# Plane 10 Lane F — adversarial privacy audit of anonymous telemetry

Base: `origin/main` `c122cf5d1ce3bce4dfeead62fd2f96c4274bc64d` (re-fetched at
start and close). At both checks no `plane10/*` lane branches were pushed, so
lanes A–E did not exist to audit directly. Per the lane brief, this audit
covers (a) the shared schema v1 contract as specified, pinned against its
spec'd builder API, and (b) the send paths that already exist on main
(update ping, opt-in error-log sharing, crash-report dialog). Contract
amendments landing here are in `src/lib/telemetry-audit.ts` (reference
semantics lanes A–E must call or match exactly; they do not replace Lane A's
`telemetry-schema.ts`). Pins: `tests/plane10/telemetry-audit.ts` — FAIL on
base (module absent), PASS on head (14 checks).

## Attack table

| # | Attack | Result | Severity | Disposition |
|---|--------|--------|----------|-------------|
| 1 | Re-identification by bucket combination | CONFIRMED by construction (see §1) | High | Amendment: publish suppression k≥10 (`suppressSmallCells`) **plus** server must not retain raw per-day payloads beyond a rolling ≤30-day window and must never expose per-day cells; suppression at publish time alone does not protect stored raw aggregates |
| 2 | Fingerprinting via 62-dim + 66-dim counter vectors | CONFIRMED, quantified (see §2): 200/200 synthetic users unique raw → 34 distinct after coarsening | High | FIXED in-lane: `coarsenCountMap` (allowlist drop, <3 → `other`, top-K=10, cap 50/key); Lane B must route both maps through it |
| 3 | Timing/linkage correlation (send time; same-day update ping + telemetry share day×version×platform) | CONFIRMED inherent (see §3) | Medium | Mitigated: `sendDelayMs` randomized sub-2h window, never launch-instant; server must hold no join key and log no IP (see §7). Residual linkability by server operator is inherent to a first-party endpoint and documented, not introduced identifiers |
| 4 | Payload smuggling (unknown keys/enums, NaN/∞, homoglyphs, duplicate JSON keys, day injection, free-form appVersion) | All refused by `assertAllowlistedTelemetry` pins 2–9 | High if absent | FIXED in-lane (client validator + raw-text duplicate scan `findDuplicateJsonKeys`); Lane E server must mirror: deny unknown fields, scan raw body for duplicate keys before parse, same count/day/version rules |
| 5 | Consent bypass (toggle race, queue survival, default-ON pref pattern, MCP/plugin access) | Default pattern hazard CONFIRMED on main; exposure surfaces CLEAN (see §5) | High | FIXED in-lane: `telemetryConsentOn` (`=== "1"` only, mirroring `loadExtendedLog`, NOT `loadAutoUpdateCheck`'s `!== "0"`). Lane D must re-check consent at send time and discard queue+accumulator on toggle-off inside the same synchronous handler |
| 6 | Queue leakage (plugin iframe, backups, .hlx/project export, support bundle) | CLEAN by construction on main (see §6) | — | No fix needed; Lane A/D pins must keep it so: queue key never serialized into project/backup/support payloads, never exposed over the plugin bridge |
| 7 | Server-side (unknown-field acceptance, IP logging, suppression bypass) | Precedent is mixed (see §7): feedback server rejects unknown fields but logs client IP on rate-limit | High | Amendment for Lane E: `deny_unknown_fields`-equivalent allowlist, duplicate-key raw scan, NO IP in any log line (rate-limit state in-memory only, hashed-or-dropped), k≥10 suppression enforced server-side on every view/export path with minimum-cell checks on all group-bys |

## 1. Re-identification (attack 1)

The per-day payload's coarse keyspace alone is large: ~4 live versions ×
3 platforms × 3 archs × ~5 osMajor values ≈ 180 cells/day before any counter
is considered, and the counter vectors (§2) split those cells further. With a
small early-adopter population many cells hold <10 installs by definition, so
"k≥10 at publish" cannot be the only control: anyone holding the raw per-day
payloads can (a) read single-install cells directly, (b) difference two
consecutive days to isolate one install's change, and (c) intersect the
update-ping counts (`?v=&p=` per day) with telemetry cells. Requirements this
imposes, beyond the contract's 30-day raw deletion: published aggregates must
be computed over windows (never single-day cells for rare combinations),
every group-by the server exposes (including ad-hoc/debug views) must apply
the same k≥10 suppression, and raw payloads must never be queryable per-day
once aggregated. `suppressSmallCells` pins the client-visible semantics;
the server half is Lane E's obligation.

## 2. Counter-vector fingerprinting (attack 2)

A 62-dim analyses map plus a 66-dim graphs map, even with small integer
counts, is effectively a fingerprint: most users touch a distinctive subset
with distinctive counts. Measured on synthetic users (200 users, unique
rare-type signatures): raw vectors are 200/200 distinct; after
`coarsenCountMap` (drop non-allowlist/zero, fold <3 into `other`, top-10,
cap 50) they collapse to 34 distinct keys — rare signatures collide into
`other` instead of identifying anyone. The coarsening keeps the product
signal that matters (which analyses/graphs are broadly popular) and cuts the
tail that only identifies. Lane B must apply it to `analysesRunByType` and
`graphsCreatedByType` before the rollup is queued; counts of 1–2 for a type
are also the least decision-relevant numbers in the payload.

## 3. Timing and update-ping linkage (attack 3)

Two linkages are inherent and were not fixable client-side beyond jitter:
the server necessarily sees source IP and arrival time for both the update
ping and the telemetry POST, and both carry day + version + platform, so the
server operator can join them for that day even with no identifier. What
client design controls: sending at launch instant makes the join trivial to
eyeball and correlates with the ping to the second. `sendDelayMs` buckets
the delay into whole minutes across a sub-2-hour window (never 0-at-launch
by construction in normal flow; the sender schedules it rather than firing
on startup), and the ≤1/day batch means no intra-day ordering signal.
The remaining mitigation is server-side discipline (§7): no IP logging, no
retained joinable raw rows beyond the 30-day window, aggregates only after.

## 4. Payload smuggling (attack 4)

`assertAllowlistedTelemetry` refuses, with pins: unknown keys at top/usage/
reliability/updateStages level (`installId`, `projectName`, …); count-map
keys outside the closed sets (a project name or `/Users/<name>/…` path used
as a map key — the realistic builder bug — never validates); non-enum
platform/arch/bucket strings; `osMajor` floats; NaN/±Infinity/fractional/
negative/>10⁶ counts; homoglyph keys (exact-match membership, Cyrillic-а
pin); `day` values that are datetimes, free text, or impossible dates
(2026-02-30); and `appVersion` anything but a plain `x.y.z` core — paths,
query-smuggling (`2.5.0&day=…`), and prerelease/build suffixes are refused
by `coarsenAppVersion`, which is also the builder's normalizer. Duplicate
JSON keys survive `JSON.parse` silently (last wins), so
`findDuplicateJsonKeys` scans raw text with string/escape awareness; Lane E
must run the equivalent over the raw body before parsing. Note the existing
norm this follows: the Rust updater already shape-validates its ping
version (`is_semver_shape`/`is_manifest_fetch_url`), while the TS
`updateCheckUrl` interpolates unvalidated — safe today only because the
shell re-validates before curl. Lane A must not copy the TS pattern; it
must build `appVersion` through the coarsening above and `platform` from
the closed enum only.

## 5. Consent bypass (attack 5)

Main has two pref-read patterns: default-ON (`localStorage.getItem(k) !== "0"`
— auto-update check, autocomplete titles, graph alerts) and default-OFF
(`=== "1"` — extended log, auto-create-info). Copying the first for a
telemetry category would opt in every install, including on upgrade where
the key is simply absent. `telemetryConsentOn` pins the second: only the
literal `"1"` is on; absent/garbage/`"true"` all read off. The toggle-off
race cannot be pinned against Lane D code that does not exist yet; the
required semantics are: consent is re-read immediately before the POST
(not only when the payload was built), and turning a category off
synchronously discards its accumulator and queued payloads in the same
handler — with the builder returning `null` whenever a category lacks
consent, per the shared spec. First-run prompting must be one-shot:
offered once, never re-asked after any answer (including "not now").

Exposure surfaces checked on main, all clean: no MCP read tool exposes
preferences or arbitrary localStorage (the read-tool surface is projects/
tables/analyses/graphs/jobs), and the plugin bridge offers granted commands
only behind a capability boundary. Any future MCP/plugin capability touching
`titer.telemetry*` keys or the consent prefs is a finding by definition.

Error-log adjacency (the realistic leak Lane C must avoid): the existing
opt-in error path sends scrubbed *free text* — including `err.name` as
`error_type` and the window title (open project name) as `action` — to the
feedback server. That path is consent-gated and out of telemetry scope, but
Lane C's `errorClasses` must be a closed taxonomy of scrubbed classes only;
reusing `error_type`/`action`/message text as class keys would put project
names and personal paths into telemetry. There is no such taxonomy on main
today (`ErrorKind` has exactly two members), so Lane C must define the
closed set; unknown classes fold to a single `other` bucket, never pass
through.

## 6. Queue leakage (attack 6)

Clean on main by construction, and the pins for A/D must preserve each leg:
plugin iframes run sandboxed `allow-scripts` with an opaque origin and no
`allow-same-origin` (`src/plugins/isolation.ts`), so they cannot read the
app document's localStorage at all; automatic backups snapshot the project
document (`.hlx` in the data folder, `src-tauri/src/backup.rs`), never
localStorage; project save/export serializes the document model, not app
storage; feedback/support payloads are built from explicit fields (the
error path above is the cautionary example, and even it never reads
storage wholesale). The telemetry queue adding one localStorage key does
not change any of this unless a lane explicitly serializes it somewhere —
which is prohibited: no project, backup, export, clipboard, or
support-bundle path may read the telemetry keys.

## 7. Server-side precedent (attack 7)

The existing first-party feedback server (`feedback-server/src/lib.rs`)
already demonstrates the right unknown-field posture — serde
`deny_unknown_fields` plus bounded context validation, with a pin
(`request_json_rejects_unknown_fields`) — and Lane E should mirror it
exactly, adding the duplicate-key raw scan (§4). The wrong precedent to
copy: its rate-limit log line includes the client IP
(`rate_limited … ip={ip}`), retained in server logs. For telemetry that
violates the contract (no IP storage): rate-limiting state stays in-memory
only and no log line may carry an IP, a raw payload, or a per-day cell.
Suppression must be enforced in the read path for every aggregate view —
a debug/export parameter that bypasses k≥10 re-opens attack 1 completely.

## Residual risks / unresolved

- Lanes A–E had not pushed at audit close; every server-side and
  send-path disposition above is a contract amendment for those lanes, not
  a verified property of their code. Re-audit their branch tips when pushed.
- Inherent server-operator linkability (attack 3) cannot be removed from a
  first-party HTTP endpoint without identifiers being replaced by something
  stronger (e.g. anonymous credentials) — out of scope and disproportionate;
  mitigated to day-granularity + no-IP-logging + 30-day raw deletion.
- `largeOpenBuckets` key vocabulary (`rowsBucket:timeBucket`) is defined by
  this audit's validator; Lane C must conform or amend both together.
- The existing update ping itself (unchanged by this round) still lets the
  channel host count per-day version×platform; combined with telemetry it
  is the §1/§3 join. No change proposed: version adoption counting is the
  stated purpose and carries no per-user data.
