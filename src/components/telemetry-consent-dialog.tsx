// First-run telemetry notice (default-on since Dec 22 2026): shown
// once, on the first run of an install that has never settled the
// telemetry choice. Anonymous aggregate telemetry (usage + reliability
// counts) is ON by default; this notice says so plainly, says what is
// never collected, and offers a one-click turn-off. "Keep it on" (or
// Escape/dismiss, which routes to the same keep) materializes the
// default as an explicit choice for still-unset categories — a
// category already turned off in Preferences stays off. "Turn off"
// writes explicit off for both and discards queued data at once.
// Either way the notice never repeats once the choice is verified
// persisted; if persistence fails it is left unsettled and shows
// again next launch rather than inverting the choice (sweep 163).
// Existing installs that settled
// the old opt-in ask never see this: their choice, including a
// decline, is unchanged. It does not block startup — the app renders
// and works behind it, and nothing can be sent before it is answered:
// the daily flush builds and sends nothing until the notice is
// settled (sweep 163), so counters collected meanwhile simply wait
// on-device. Changing your mind later is one switch per kind
// in Preferences ▸ Privacy, where the exact sample payload is shown.
import * as React from "react";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import {
  loadTelemetryAsked,
  settleTelemetryNotice,
  shouldAskTelemetry,
  TELEMETRY_CONSENT_CHANGED_EVENT,
} from "../lib/telemetry-consent";

export function TelemetryConsentDialog() {
  const [open, setOpen] = React.useState(shouldAskTelemetry);

  // Another window settling the notice closes this one, so the user
  // is never notified twice (the consent-changed event fires on every
  // settled choice).
  React.useEffect(() => {
    if (!open) return;
    const onChanged = () => {
      if (loadTelemetryAsked()) setOpen(false);
    };
    window.addEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
  }, [open]);

  const choose = (keepOn: boolean) => {
    settleTelemetryNotice(keepOn);
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onClose={() => choose(true)}
      dismissLabel="Keep it on"
      title="Anonymous telemetry is on"
      description="Titer sends anonymous, aggregate counts about how the app itself behaves — usage and reliability — at most one small summary a day. It is on by default; you can turn either kind off anytime in Preferences ▸ Privacy."
      footer={<Button onClick={() => choose(false)}>Turn off</Button>}
    >
      <div className="flex flex-col gap-2">
        <p className="text-regular text-primary">
          Usage counts: how many analyses and graphs of each kind, imports and exports by file type, coarse
          table-size buckets, and similar tallies.
        </p>
        <p className="text-regular text-primary">
          Reliability counts: sessions started and ended cleanly, crashes, errors by kind, and coarse
          startup-time buckets — in the same daily summary.
        </p>
        <p className="text-regular text-secondary">
          Never collected: file contents or your data, file names or paths, table or column names, anything
          you typed, AI prompts or answers, or any account, email, or persistent ID — and IP addresses are
          not stored. Sent payloads are deleted on the server within 30 days; only combined counts are kept,
          and counts from fewer than 10 installs are never shown. The exact payload is shown in Preferences ▸
          Privacy before anything is sent.
        </p>
      </div>
    </Dialog>
  );
}
