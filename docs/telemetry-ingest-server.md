# Telemetry ingest server — spec (Round 10, Lane E)

Status: **deployed.** `POST /channel/telemetry` is live on the channel
worker (allowlist validation, no IP/UA storage, k>=10 aggregate
suppression, 30-day purge; verified live 2026-12-16 — an invalid
payload answers 400, not 404). The reference validator/aggregator in
`src/lib/telemetry-ingest.ts` (pure TypeScript, conformance-tested by
`tests/plane10/ingest.ts`) remains the behavior contract the worker
port must match. The sections below are the original spec, kept as
that contract.

## Where production server code must live, and who deploys it

There is **no server code home in this repo**. The first-party channel
host `https://titer.smitpatel.net` is served by a Cloudflare Worker
(`worker.js`, R2-backed) that lives outside this repo, alongside the
release tooling in `scripts/publish-v1.2.py` (`CHANNEL_BASE =
"https://titer.smitpatel.net"`, Cloudflare API upload of `worker.js`).
`site/` in this repo is static HTML only, deployed by an external script.

Therefore:

- The ingest route lives in that **existing channel worker** as
  `POST /channel/telemetry`, sibling to `/channel/version.json`
  (deployed 2026-12-16; verified live again 2026-12-22 — CORS
  preflight answers 204, invalid payloads answer 400). The worker
  source and deploy scripts live outside this repo with the release
  tooling (`worker.js`, `deploy-telemetry.py`).
- Aggregate views (`GET /_telemetry`) are maintainer-internal and
  gated on the worker's `UPLOAD_TOKEN` secret, which is rotated per
  publish run and not stored — so between publishes the aggregates
  cannot be read until the next publish sets a known token. That is
  a known operability gap, not a collection failure: consented
  payloads (default-on with opt-out since 2.16) are accepted and
  aggregated regardless.
- Never generate or configure production keys for this; the route needs
  no secrets (no auth, no signing — identity is deliberately absent).

## Endpoint

`POST https://titer.smitpatel.net/channel/telemetry`

- Request: `application/json` body = one shared-schema-v1 daily payload
  (see `src/lib/telemetry-ingest.ts` for the exact allowlist). Max
  16,384 bytes (checked from `Content-Length` before parsing).
- Response: `202` `{}` on accept; `400` on invalid JSON/payload; `413`
  on oversized; `429` on rate limit. Bodies carry no detail beyond the
  status — error text must never echo payload content back.
- The handler reads **only** the body and `Content-Length`. It must not
  read or store `User-Agent`, `Referer`, or any header beyond length.
  (CORS: the worker should either answer `Access-Control-Allow-Origin`
  for this path alone — the payload carries no credentials, so `*` is
  safe here — or the client must route via the app shell like the
  channel-manifest fetch. Decide at deploy; see `telemetry-send.ts`.)

## Validation rules (server rejects; nothing partial is stored)

Implemented by `validateTelemetryPayload` — the worker port keeps these:

1. Unknown fields **at every nesting level** (top, `usage`, `reliability`,
   `updateStages.<stage>`) reject the whole payload.
2. `v` must be `1`; `day` a real `YYYY-MM-DD` calendar date (day
   granularity is the finest timestamp that exists — no times, ever);
   `platform` ∈ {macos, windows, linux}; `arch` ∈ {arm64, x64, other};
   `appVersion` matches `x.y.z`; `osMajor` is `null` or integer 0–40.
3. Count maps: keys only from the schema enumerations —
   `analysesRunByType` from the 62-type `AnalysisType` union,
   `graphsCreatedByType` from the `GraphType` union, fixed format/bucket
   sets for the rest, `errorClasses` from the error-log taxonomy
   (`uncaught-exception`, `unhandled-rejection`, `rust-panic`, `other`). Values are
   integers 0–1,000,000. Strings, floats, negatives, and huge counts
   reject. There is no free-text field anywhere in the schema, so names,
   paths, prompts, and data values have nowhere to enter.
4. Payloads over 16,384 bytes reject before JSON parsing.
5. Duplicate JSON keys in the raw body reject before parsing
   (`findDuplicateJsonKeys` in `telemetry-audit.ts`): `JSON.parse`
   silently keeps the last value, so a smuggled first `v`/`day` would
   otherwise pass unseen.

## Rate limiting — and the honest tension

Legitimate clients send at most one payload/day. The reference limiter
(`RateLimiter` in `telemetry-ingest.ts`): token bucket per key, burst 3,
refill 1 token / 8 h (≈3/day sustained), max 10,000 tracked keys with
least-recently-touched eviction.

The tension, plainly: a per-sender key without identity means the source
IP. The IP is used **only** as the in-memory bucket key — never stored
with a payload, never logged, never persisted; it dies with the isolate.
Lab NAT shares one bucket, which the burst of 3 absorbs. If even that
transient use is unacceptable, drop rate limiting entirely: the size cap
+ allowlist + parse-before-store order still bound abuse. That is a
deploy-owner decision; the reference code implements the bucket because
an unthrottled public POST endpoint is an attractive free compute sink.

## Storage schema (aggregate-only after 30 days)

Raw store (ephemeral, 30-day TTL):

| column | source | notes |
|---|---|---|
| `day` | payload | YYYY-MM-DD |
| `app_version`, `platform`, `arch`, `os_major` | payload | coarse enums |
| `usage_json`, `reliability_json` | payload | validated rollups only |

No IP, no UA, no timestamps finer than `day`, no install/user/device ID
column exists to fill. Aggregates are folded from raw rows daily
(`aggregatePayloads`): one row per `day × appVersion × platform × arch ×
osMajor` cell with `installs` = payload count and summed rollup maps.

**Retention job:** daily scheduled handler runs `purgeRawRecords(rows,
today)` and deletes the purge set. Rule: a row exactly 30 days old is
kept; 31 days old is deleted. Aggregates are never deleted by this job.

## Small-cell suppression

No aggregate cell backed by fewer than **10 installs** is published or
shown in any view: its value renders as `null` (suppressed), never the
real count (`suppressBelowThreshold`, applied in every view below).
Thresholds apply to the installs backing the cell, so a rare
version×platform slice stays dark until it has real adoption.

## Internal aggregate views (pure functions over cells)

- `versionAdoptionView` — installs by `appVersion × platform`.
- `rankedCountsView` — feature counts ranked (e.g. analyses by type,
  imports by format), suppressed counts read `null`.
- `crashFreeRatioView` — `cleanExits / (cleanExits + crashes)`; `null`
  when <10 installs or no recorded exits (never a fake 0%/100%).
- `updateFunnelView` — per update stage `{ok, fail, okRate}`; rate is
  `null` on zero attempts, never NaN.

These views are for the maintainer's internal dashboard only; there is
no public telemetry page and no per-install query exists to build one on.

## What was deliberately cut

- **No per-install rows in views, ever** — with no identity there is
  nothing to join on, and a "sessions per install" metric would require
  inventing the ID the contract forbids.
- **No hourly timestamps** — day granularity is enough for adoption and
  funnel decisions; finer clocks only aid fingerprinting.
- **No IP-derived install counting** — the update-check ping already
  counts adoption per version/platform without storage; ingest installs
  = payload rows, period.
- **No error-message text** — `errorClasses` counts coarse classes only;
  messages stay in the existing opt-in error-log channel (default OFF),
  which is a separate consent and a separate surface.
