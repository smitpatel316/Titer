# Telemetry in Titer: what is sent, what is never sent

Titer is local-first. Your projects, files, and data stay on your computer.
This page describes the small amount of anonymous, aggregate information
Titer sends by default (either kind can be turned off in Preferences),
and everything it never sends.
The machine-readable contract is the schema module
[`src/lib/telemetry-schema.ts`](../src/lib/telemetry-schema.ts) (schema v1);
this page is the plain-language version of the same contract.

## The short version

- **Anonymous.** There is no account, email, user id, device id, or install
  id — anywhere. If a measurement needed identity to be useful, it was cut.
- **Counts and coarse buckets only.** Titer sends one small daily summary:
  how many analyses of each kind ran, how many graphs were created, which
  file formats were imported/exported, bucketed table sizes, and reliability
  counts (sessions, crashes, error classes, update outcomes). Days, never
  times. Buckets, never exact sizes or durations.
- **On by default, off in one click.** Both categories — *Usage* and
  *Reliability* — are on by default for new installs, separately
  switchable in Preferences ▸ Privacy, with a one-time first-run
  notice. A kind you turned off — or declined under the old opt-in
  ask — stays off; the default never overrides a recorded choice.
  Turning one off stops collecting it immediately and deletes
  anything still queued for it on this computer.
- **You can see it before it sends.** Preferences shows a real sample
  payload ("exactly what is sent") built by the same code that builds the
  real thing, and lets you inspect and delete the on-device queue.
- **At most one send a day**, batched, to Titer's own server. Offline means
  a silent no-op. Telemetry can never crash or block the app.
- **Kept briefly.** Raw daily summaries are deleted on the server within
  30 days; only long-term aggregates (with small-cell suppression — no
  group smaller than 10 installs is ever published) are kept.

## What is collected (schema v1)

Every field, exactly. The server rejects payloads with any other field.

Daily context (always present on a sent payload):

| Field | Meaning | Example |
|---|---|---|
| `v` | Schema version | `1` |
| `day` | Day only — never a time | `2026-01-15` |
| `platform` | Operating system family | `macos` |
| `arch` | CPU family | `arm64` |
| `appVersion` | Titer version, `x.y.z` only | `2.4.0` |
| `osMajor` | OS major version, or `null` | `15` |

Usage rollup (only while Usage is on):

| Field | Meaning |
|---|---|
| `analysesRunByType` | Count per analysis kind (the 62 shipped analysis types, by name — e.g. `anova`) |
| `graphsCreatedByType` | Count per graph kind (the shipped graph types, by name) |
| `importsByFormat` | Count per file format: `csv`, `xlsx`, `pzfx`, `prism`, `hlx`, `pzf`, `other` |
| `exportsByFormat` | Same formats, for exports |
| `tableSizeBuckets` | Tables opened/created per size bucket: under 100 rows, 100–1k, 1k–10k, 10k–100k, 100k–500k, over 500k |
| `aiChatDaysByProviderClass` | Days AI chat was used, by provider class: `anthropic`, `openai`, `google`, `ollama`, `other` (never which model, endpoint, or key) |
| `mcpDistinctToolsBucket` | Distinct MCP tools used that day, bucketed: `0`, `1-5`, `6-20`, `21+` (never which tools) |
| `pluginsEnabledBucket` | Enabled plugins, bucketed: `0`, `1`, `2-5`, `6+` (never which plugins) |
| `flowJoUsedDays` | Days FlowJo-style flow views were used (0 or 1 per daily payload in practice) |

Reliability rollup (only while Reliability is on):

| Field | Meaning |
|---|---|
| `sessionsStarted` / `cleanExits` / `crashes` | Session markers for the day |
| `errorClasses` | Counts per error class — only `uncaught-exception`, `unhandled-rejection`, `rust-panic`, `other` (the error log's own taxonomy, never messages) |
| `coldStartBucket` | App starts per duration bucket: under 1s, 1–2s, 2–5s, 5–10s, over 10s |
| `largeOpenBuckets` | Large opens per (size bucket × duration bucket) |
| `updateStages` | Update attempts per stage (`check`/`download`/`install`/`relaunch`), each `{ok, fail}` |
| `refusedLaunches` | Launches refused by the session gate |

Counts are sparse: a zero count is simply absent, which is also why a
payload with nothing consented or nothing measured is never built at all.

## What is NOT collected — ever

- No user, device, install, account, or session identifier; no email.
- No IP addresses stored, no fingerprinting, no advertising ids.
- No file names, file paths, project/table/column/sheet names.
- No data values, table contents, or file sizes beyond the buckets above.
- No AI prompts, responses, model names, endpoints, or API keys.
- No free text of any kind; no error messages or stacks in telemetry
  (error *classes* only — the separate, opt-in error-log sharing below is
  unchanged and distinct).
- No timestamps finer than the day; no session lengths; no geography.
- No per-user history: each daily payload stands alone, unlinked.

## Consent, the queue, and deleting your data

- **Separate switches, on by default for new installs.** Preferences ▸
  Privacy → Usage telemetry and Reliability telemetry each start on
  unless a choice was already recorded (an explicit off, or a decline
  under the old opt-in ask, is kept forever). The existing update
  check is unchanged by these switches (see below).
- **Preview first.** Each switch shows the exact sample payload that
  category produces, generated by the sending code itself.
- **On-device queue.** Finished daily payloads wait in one local
  storage entry (`titer.telemetry-queue-v1`), at most 31 days' worth,
  until the once-a-day send. You can inspect it in Preferences and
  delete it there; deleting removes every waiting payload.
- **Turning a category off** stops its collection immediately and
  discards its queued data on this computer (a mixed payload keeps the
  other category; a payload with only that category is deleted).
- **Offline** is a silent no-op: nothing retries aggressively, nothing
  blocks startup, and a failure to send never surfaces as an error.

## Retention

Raw daily payloads are deleted on the server within **30 days** of
receipt. What remains afterwards are aggregates only, and no aggregate
cell built from fewer than 10 installs is published or shown
(small-cell suppression).

## Sends that predate this system (unchanged)

For completeness, the sends that already existed before this schema —
none of them is widened by telemetry v1:

- **Update check.** On launch (and on demand) Titer fetches the channel
  manifest from `titer.smitpatel.net`, carrying only `?v=<version>&p=<platform>`
  so adoption can be counted per version/platform. No identifier.
- **Error-log sharing (opt-in, default off, separate switch).** If you
  opted in, scrubbed error reports (type, scrubbed message/stack, app
  version, OS, window title) are posted to the feedback server; paths are
  scrubbed on-device and again in the shell, and the extended local-only
  detail is never sent. The crash-report dialog (seq 453) reads the same
  log and only ever sends through that same opt-in.
- **Feedback and AI features** send only what you explicitly submit
  (a feedback report you write; an AI chat request to the provider you
  configured). Plugin network access is gated by per-plugin permission.
