// Privacy / telemetry consent panel (Round 10, Lane D): the two
// switches (usage, reliability — on by default for never-asked
// installs, explicit off always respected), the exact payload
// this machine would send, and the on-device send queue with per-item and
// all delete. Mounted in Preferences ▸ Privacy and in the UI-test fixture.
// Turning a switch off stops that category at once: setTelemetryConsent
// discards its queued payloads and rollup, and this panel re-reads both
// the preview and the queue so the user sees the discard happen.
import * as React from "react";
import { Button, Switch } from "../ui/controls";
import {
  buildTelemetryPreview,
  loadTelemetryConsent,
  setTelemetryConsent,
  TELEMETRY_CONSENT_CHANGED_EVENT,
  type TelemetryPreview,
} from "../lib/telemetry-consent";
import {
  clearTelemetryQueue,
  deleteTelemetryQueueItem,
  loadTelemetryQueue,
  type TelemetryCategory,
  type TelemetryPayload,
} from "../lib/telemetry-schema";

function queueSummary(payload: TelemetryPayload): string {
  const parts: string[] = [];
  if (payload.usage !== undefined) parts.push("usage");
  if (payload.reliability !== undefined) parts.push("reliability");
  return parts.join(" + ");
}

export function TelemetryConsentPanel() {
  const [consent, setConsent] = React.useState(loadTelemetryConsent);
  const [preview, setPreview] = React.useState<TelemetryPreview>(buildTelemetryPreview);
  const [queue, setQueue] = React.useState<TelemetryPayload[]>(loadTelemetryQueue);
  const [expanded, setExpanded] = React.useState<number | null>(null);

  const usageDescriptionId = React.useId();
  const reliabilityDescriptionId = React.useId();
  const previewHeadingId = React.useId();
  const queueHeadingId = React.useId();

  const refresh = React.useCallback(() => {
    setConsent(loadTelemetryConsent());
    setPreview(buildTelemetryPreview());
    setQueue(loadTelemetryQueue());
  }, []);

  // Re-read on mount (another window may have changed a switch) — the same
  // open-time re-read the rest of Preferences does — and whenever consent
  // changes anywhere (the first-run dialog turning a kind on must light
  // this panel's switch without a reopen).
  React.useEffect(refresh, [refresh]);
  React.useEffect(() => {
    window.addEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, refresh);
  }, [refresh]);

  const toggle = (category: TelemetryCategory) => (on: boolean) => {
    setTelemetryConsent(category, on);
    refresh();
  };

  const removeItem = (day: string) => {
    deleteTelemetryQueueItem(day);
    setExpanded(null);
    refresh();
  };

  const removeAll = () => {
    clearTelemetryQueue();
    setExpanded(null);
    refresh();
  };

  const nothingConsented = !consent.usage && !consent.reliability;

  return (
    <div className="flex flex-col gap-3">
      <p className="text-regular text-primary">
        Titer sends anonymous, aggregate counts about how the app itself behaves, to help decide what to
        build and fix. Both kinds are on by default for new installs — turn either off below and it stops at
        once; a kind you turned off (or declined before) stays off. Nothing here has an account, an email, or
        any ID for you, your computer, or this install, and IP addresses are not stored.
      </p>

      <label className="flex items-center justify-between gap-4 text-regular">
        Share anonymous usage counts
        <Switch
          checked={consent.usage}
          aria-label="Share anonymous usage counts"
          aria-describedby={usageDescriptionId}
          onChange={toggle("usage")}
        />
      </label>
      <p id={usageDescriptionId} className="text-small text-secondary">
        {consent.usage
          ? "On — at most once a day, Titer sends one small summary of counts only: how many analyses and graphs of each kind, imports and exports by file type, coarse table-size buckets, which AI provider class was used on which days (never prompts or answers), and similar tallies."
          : "Off — nothing about how you use Titer leaves this computer. On would send, at most once a day, counts only: analyses and graphs by kind, imports/exports by file type, coarse table-size buckets, and tallies like these — never file names, table or column names, your values, or anything you typed."}
      </p>

      <label className="flex items-center justify-between gap-4 text-regular">
        Share anonymous reliability counts
        <Switch
          checked={consent.reliability}
          aria-label="Share anonymous reliability counts"
          aria-describedby={reliabilityDescriptionId}
          onChange={toggle("reliability")}
        />
      </label>
      <p id={reliabilityDescriptionId} className="text-small text-secondary">
        {consent.reliability
          ? "On — at most once a day (in the same daily summary), Titer sends counts only: sessions started and ended cleanly, crashes, errors by kind, and coarse startup-time buckets. No error text, messages, or stacks."
          : "Off — nothing about stability leaves this computer. On would send counts only: sessions, clean exits, crashes, errors by kind, and coarse time buckets — never error messages or text."}
      </p>

      <p className="text-small text-secondary">
        Turning a switch off stops that kind at once and deletes its queued payloads and tallies from this
        computer. Sent payloads are deleted on the server within 30 days; only combined counts are kept after
        that, and counts from fewer than 10 installs are never shown. The separate update check is unchanged:
        it sends only the app version and platform.
      </p>

      <div className="flex flex-col gap-2">
        <h4 id={previewHeadingId} className="text-regular font-semibold">
          Exactly what is sent
        </h4>
        <p className="text-small text-secondary" aria-describedby={previewHeadingId}>
          {preview.source === "this-machine"
            ? "From this machine — built from the tallies collected here so far, with the kinds that are on."
            : nothingConsented
              ? "Nothing is sent while both switches are off. This example shows the exact shape one day's payload would take if you turned a kind on."
              : "Example — this machine has no tallies to show yet. This is the exact shape a day's payload takes, filled with ones and zeros."}
        </p>
        <pre
          aria-labelledby={previewHeadingId}
          className="max-h-64 overflow-auto rounded-md bg-control p-3 text-small text-primary"
        >
          {JSON.stringify(preview.payload, null, 2)}
        </pre>
      </div>

      <div className="flex flex-col gap-2">
        <h4 id={queueHeadingId} className="text-regular font-semibold">
          Waiting to be sent (on this computer)
        </h4>
        {queue.length === 0 ? (
          <p className="text-small text-secondary">
            Nothing is queued. When a kind is on, its daily payload is built here and waits in this list until
            the once-a-day send.
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {queue.map((payload, index) => (
                <li key={`${payload.day}-${index}`} className="rounded-md bg-control p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-regular">
                      {payload.day} — {queueSummary(payload)}
                    </span>
                    <span className="ml-auto flex gap-2">
                      <Button
                        aria-label={`${expanded === index ? "Hide" : "Show"} queued payload for ${payload.day}`}
                        aria-expanded={expanded === index}
                        onClick={() => setExpanded(expanded === index ? null : index)}
                      >
                        {expanded === index ? "Hide" : "Show"}
                      </Button>
                      <Button aria-label={`Delete queued payload for ${payload.day}`} onClick={() => removeItem(payload.day)}>
                        Delete
                      </Button>
                    </span>
                  </div>
                  {expanded === index && (
                    <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-surface p-2 text-small text-primary">
                      {JSON.stringify(payload, null, 2)}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
            <div>
              <Button aria-label="Delete all queued payloads" onClick={removeAll}>
                Delete all queued
              </Button>
            </div>
          </>
        )}
      </div>

      <p className="text-small text-secondary">
        Anonymous by design: no account, email, install ID, or fingerprint is collected or stored with a
        payload, and payloads carry no file names, paths, table or column names, values, prompts, or keys —
        counts and coarse buckets only. One honest limit: as with any network request, the receiving server
        can see the request itself arrive; Titer adds no identifier to it and keeps nothing that links one
        day&apos;s payload to another&apos;s beyond the coarse day, platform, and version fields shown above.
      </p>
    </div>
  );
}
