// First-run telemetry ask (Round 10, Lane D): shown once, until the user
// answers — Enable usage, Enable reliability, or Not now. No choice is
// preselected, all three buttons carry equal weight, and "Not now" (or
// Escape, which the Dialog routes to the same dismiss) persists the
// dismissal forever: the ask never repeats. It does not block startup —
// the app renders and works behind it, and either enable is just the
// Preferences ▸ Privacy switch turned on early; changing your mind later
// is one switch there, and turning a switch off deletes queued payloads
// for that kind from this computer.
import * as React from "react";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import {
  loadTelemetryAsked,
  markTelemetryAsked,
  setTelemetryConsent,
  shouldAskTelemetry,
  TELEMETRY_CONSENT_CHANGED_EVENT,
} from "../lib/telemetry-consent";
import type { TelemetryCategory } from "../lib/telemetry-schema";

export function TelemetryConsentDialog() {
  const [open, setOpen] = React.useState(shouldAskTelemetry);

  // Another window answering closes this one, so the user is never asked
  // twice (the consent-changed event fires on every settled choice).
  React.useEffect(() => {
    if (!open) return;
    const onChanged = () => {
      if (loadTelemetryAsked()) setOpen(false);
    };
    window.addEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(TELEMETRY_CONSENT_CHANGED_EVENT, onChanged);
  }, [open]);

  const choose = (category: TelemetryCategory | null) => {
    if (category !== null) setTelemetryConsent(category, true);
    markTelemetryAsked();
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onClose={() => choose(null)}
      dismissLabel="Not now"
      title="Help improve Titer, anonymously?"
      description="Two optional kinds of anonymous counts. Both are off unless you turn one on — and you can turn either off again anytime in Preferences ▸ Privacy."
      footer={
        <>
          <Button onClick={() => choose("usage")}>Enable usage</Button>
          <Button onClick={() => choose("reliability")}>Enable reliability</Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <p className="text-regular text-primary">
          Usage counts: how many analyses and graphs of each kind, imports and exports by file type, coarse
          table-size buckets, and similar tallies — at most one small summary a day.
        </p>
        <p className="text-regular text-primary">
          Reliability counts: sessions started and ended cleanly, crashes, errors by kind, and coarse
          startup-time buckets — in the same daily summary.
        </p>
        <p className="text-regular text-secondary">
          Never sent: file names or paths, table or column names, your data values, anything you typed, AI
          prompts or answers, or any account, email, or install ID. Sent payloads are deleted on the server
          within 30 days; only combined counts are kept. The exact payload is shown in Preferences ▸ Privacy.
        </p>
      </div>
    </Dialog>
  );
}
