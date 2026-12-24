# Privacy in Titer

Titer works on your computer. Your projects, tables, and results stay in
your files. The only things that leave it are the anonymous aggregate
telemetry below (on by default, easy to turn off), the update check,
and features you explicitly use that send something specific — this
page says exactly what each of them sends.

## Anonymous telemetry (on by default, opt-out)

Titer has two kinds of anonymous, aggregate telemetry about how the
app itself behaves: usage counts and reliability counts. Both are
**on by default** for new installs and for existing installs that were
never asked, each one separately switchable in
**Preferences ▸ Privacy**, and a first-run notice says so and
offers a one-click turn-off. If you turned a kind off before — or
declined it under the old opt-in ask — it stays off; defaults never
override a choice you already made. Turning one off stops it
immediately and deletes its queued payloads and tallies from your
computer.

At most once a day, a kind that is on contributes its counts to one small
daily summary built on your computer. The summary waits in a queue on
your computer first — you can inspect it, delete any item, or Delete all
queued payloads in Preferences ▸ Privacy. If you are offline, nothing
happens and nothing is retried loudly; the next day simply builds a new
summary.

### What the usage kind sends

Counts and coarse buckets only:

- analyses run, by analysis type (for example "anova: 3") — never your
  tables, columns, or values;
- graphs created, by graph type;
- imports and exports, by file format (csv, xlsx, pzfx, prism, hlx, pzf,
  other);
- how many tables were opened or created in each size bucket (under 100
  rows, 100–1k, 1k–10k, 10k–100k, 100k–500k, over 500k);
- on how many days the AI chat was used, by provider class (anthropic,
  openai, google, ollama, other) — never prompts or answers;
- a bucket for how many distinct MCP tools were used
  (0, 1–5, 6–20, 21+), a bucket for enabled plugins (0, 1, 2–5, 6+), and
  the number of days the FlowJo module was used.

### What the reliability kind sends

Counts and coarse buckets only:

- sessions started, clean exits, and crashes (counts);
- errors by kind (uncaught exception, unhandled rejection, or other) —
  never error messages or text;
- cold-start times in coarse buckets (under 1s, 1–2s, 2–5s, 5–10s, over
  10s);
- large-open times as table-size bucket × time bucket counts;
- update check/download/install/relaunch successes and failures;
- refused launches (the app was asked to start but would not).

Every field of both kinds is listed in the schema the app builds
payloads from (`src/lib/telemetry-schema.ts`), and Preferences ▸ Privacy
shows a live preview of the exact payload — from this machine's own
tallies when there are any — before anything is sent.

### What is never sent

- no account, email, name, or any identifier for you, your computer, or
  this install (there is no install ID);
- no file names or file paths;
- no project, table, or column names;
- no data values, and no file contents;
- no free text of any kind: no notes, no prompts, no AI responses, no
  error messages, no keys, passwords, or tokens;
- no precise timestamps — the day only (`YYYY-MM-DD`);
- no device fingerprinting. Platform, architecture, app version, and
  operating-system major version are the coarsest environment facts sent,
  and only with a telemetry payload from a kind that is on.

### Retention

Raw daily payloads are deleted on the server **within 30 days** of
receipt. After that only combined aggregates remain — and any aggregate
built from fewer than 10 installs is never shown or published
(small-cell suppression), so a rare combination cannot single anyone out.

### Turning it off and deleting queued data

- **Turn off:** Preferences ▸ Privacy, switch the kind off. Collection
  stops at once, and queued payloads for that kind — plus its tallies on
  this computer — are discarded right away.
- **Delete queued payloads:** in the same section, expand any queued
  item to see its exact JSON, delete it singly, or choose **Delete all
  queued** to empty the queue.
- The first-run notice stops appearing once your choice is saved. Keeping
  telemetry on, turning it off there, or dismissing the notice settles
  it, and Titer does not show it again after that saved choice. If
  saving your choice fails, Titer leaves the notice unsettled and
  shows it again next launch, so a failed save never silently settles
  it. Installs that already answered the old opt-in ask never see the
  notice, and their answer stands.

### An honest note on "anonymous"

"Anonymous" here means the payload itself carries no identifier and
nothing links one day's payload to another's beyond the coarse day,
platform, architecture, app version, and OS-major fields shown in the
preview. One limit is worth stating plainly: like any network request,
the request itself arrives at the server from a network address — that
is how the internet works. Titer adds no identifier to the payload and
does not store an address with it, but no network feature can promise
more than that. Telemetry goes only to Titer's own first-party endpoint
(no third-party analytics services), and telemetry failures never crash
or block the app.

## The update check (unchanged, existing behaviour)

Separately from the telemetry above, Titer's existing update check asks
the update channel whether a newer version exists. That request carries
only the app's version and platform (`?v=…&p=…`) so adoption can be
counted per version and platform. It has no identifier, and it is not
part of the telemetry switches above. The automatic check can be turned
off in Preferences ▸ General; a manual Check for Updates always remains
available.

## Error reports and feedback (separate, existing opt-ins)

Opt-in error-report sharing and feedback sharing are separate choices
with their own records (offered at first run and toggleable in
Settings). They are not part of the telemetry above: error reports carry
scrubbed error text only when you turned that sharing on, and local log
detail marked local-only never leaves the computer.
