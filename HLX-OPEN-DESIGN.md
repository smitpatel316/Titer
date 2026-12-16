# Opening `.hlx` files: where the time goes, and what could actually move it

Status: **Option C shipped in 2.1.0.** Large `.hlx` texts (at or above
`PARSE_WORKER_MIN_CHARS` = 2,000,000 chars) parse in a Web Worker via
`parseProjectTextAsync` (`src/lib/project-parse.ts` +
`src/lib/project-parse.worker.ts`), streaming the validated payload back
in row chunks; smaller files keep the synchronous path, and any worker
failure falls back to it. Options A and B remain deferred as written
below. The measurements in this note are the pre-worker baseline that
motivated C — they describe the synchronous path, not current open
behaviour for large files.

## Where the time goes today

Opening a 500k-row project (19.4 MB `.hlx` text, 3 data columns) costs
~278–307ms end to end on the dev machine (absolute numbers drift ±30%
with machine load; the *shares* are stable across sessions):

| Leg | Cost | Notes |
|---|---|---|
| Duplicate-id scan (`nodeKeySpans`) | ~62ms | indexOf string hops in JS |
| `JSON.parse` | ~158–216ms | native C++, the single biggest leg |
| Validation (`parseProjectFile`) | ~47ms (after the fast-rows slice) | `readRows` + per-node repairs |
| Everything else (store install, first read) | small | incremental dataset read |

Two rounds of JS-side slices against the scan and validation legs are
done (#29 fastpath, fast-rows). Repeated attempts to beat the scan with
flat/depth scanners measured *slower or equal* in V8 — the remaining JS
legs are at the floor for this architecture. `JSON.parse` is native
code; no JS-side parse loop will beat it. That leaves three structural
options, below.

## Option A — Rust read path (same file format)

Move scan + parse + validate into a Tauri command; JS calls it with the
file text (or the path) and receives the validated payload.

- **Format compatibility: perfect.** Files stay byte-identical JSON.
  Old releases open new files and vice versa; nothing to version.
- **The catch is transfer, not parse.** Returning the payload as a JSON
  string means JS parses it again (wash). Returning the object graph
  through a Tauri command is no better: pinned Tauri 2.12.5 serializes
  ordinary command returns to JSON, not structured clone, so the
  object-return path costs the same serialize-plus-parse as the
  string. (The ≈170ms structured-clone figure measured at 500k rows
  is a worker `postMessage` proxy — see Option C — and does not
  measure this IPC path; the IPC cost itself is unmeasured, but the
  JSON round-trip argument already caps the gain.) The gain only materializes if Rust returns a
  compact binary encoding (e.g. postcard of the normalized payload)
  *and* JS decodes it faster than `JSON.parse` — plausible for
  columnar typed arrays, unproven until spiked.
- **Parity cost is the real mountain.** `parseProjectFile` is not a
  schema check; it is a repair pipeline with observable order:
  case-canonical key spelling, unknown-key carry-through (FF-F12),
  per-node field validation and drops, cell normalization
  (`cellText`, `""`→null, beyond-width counting), summary-table
  reshaping and row splicing, calculated/linked-paste validation,
  duplicate-id rescue with renamed copies and warnings (FF-F19),
  empty-file allowance (seq 746), issue ordering. Porting it to Rust
  means reimplementing every repair bit-for-bit, then proving it with
  a differential harness (envelope fuzz old-vs-new — the perf rounds
  already built this shape of oracle for the JS slices). This is a
  multi-week-feeling port hiding inside a "parse" ticket.
- **Projected gain if it works:** open ~150ms instead of ~280ms at
  500k rows. Meaningful, not transformative.

## Option B — Binary project format (schemaVersion 2)

Write `.hlx` as a binary/container format (columnar cells, typed
arrays); read JSON (v1) forever, binary (v2) natively.

- **Open gain is the largest available:** no text parse at all;
  columnar decode is memcpy-shaped. Realistically ~280ms → ~60–90ms
  at 500k rows (dominated by array allocation + validation).
- **Compatibility break is explicit and unavoidable:** a v2 file does
  not open in the previous release. The hard rule allows this only as
  a versioned, called-out break. In a minor release (2.1.0 = capability
  headline) that is a poor trade; it belongs at a major boundary, or
  behind a "write v2 only on explicit export" user choice (which then
  surprises collaborators opening the file elsewhere).
- Dual-write (JSON + binary sidecar) negates the *write* cost saving
  and complicates the container; readers still need the full v1 path.

## Option C — Parse in a worker (same code, off the UI thread)

Run scan + `JSON.parse` + validate in a Web Worker; post the result back.

- **Wall-clock: a wash** (transfer measured ≈170ms at 500k rows,
  against ~260ms of parse+validate moved off-thread). **Responsiveness:
  expected win, not yet proven** — the 260ms parse+validate freeze
  moves off the UI thread, but how much receiver-side work the
  returned object graph still costs on the UI thread in the target
  webview is unmeasured (the 170ms clone proxy does not measure it),
  so the window staying interactive during the worker leg is
  expected, not certain, until a worker round trip is spiked there.
- **Parity cost: near zero.** Same code, same semantics, same errors;
  the differential surface is only the transfer. Worker availability
  in the Tauri webview is standard.
- This is the cheapest option to ship; its benefit (no parse freeze)
  is expected but unverified in the target webview without a spike.

## Option D — Status quo

Accept ~280ms opens at 500k rows (~44ms at 100k). Lab-scale projects
rarely reach 500k rows; the freeze is noticeable but brief, and every
leg is already profiled to its floor in JS.

## Recommendation

1. **If the open freeze is the complaint, do C** (worker). Days of
   work, no semantics ported; the parse freeze moves off-thread
   (receiver-side cost unverified in the target webview — see above).
2. **Spike A's binary return before committing to it.** One weekend
   experiment: Rust command that parses + validates a 500k fixture and
   returns postcard bytes; measure JS decode + total vs status quo.
   Only proceed if the end-to-end number beats ~150ms.
3. **Defer B to a major-version decision.** It is the biggest lever
   and the only one that changes what a `.hlx` file *is*; that choice
   belongs with a release-planning conversation, not a perf PR.

## Decisions needed from Smit/Atlas

(The Option C question below was resolved by shipping it in 2.1.0; the
format-break and Rust-port questions remain open.)

- Is the ~280ms open freeze at 500k rows a user-visible problem worth
  C, or is wall-clock the metric that matters (→ spike A)?
- Is a format break (B) ever acceptable in a minor, or strictly major?
- Who owns a Rust port of `parseProjectFile` semantics if A proceeds?
  (The repair-order parity surface above is the estimate to beat
  down before committing.)
