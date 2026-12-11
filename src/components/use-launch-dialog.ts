// React binding for the launch dialog queue (seq 693, see
// src/lib/launch-dialog-queue.ts). A surface reports its phase —
// "pending" while its show-check is still settling, "ready" when it
// wants to present, "off" when it decided not to show or has closed —
// and renders its dialog open only when the hook says granted. Manual
// (on-demand) opens don't go through here: the user asked, they show.
import * as React from "react";
import { launchDialogQueue, type LaunchDialogId } from "../lib/launch-dialog-queue";

export type LaunchDialogPhase = "pending" | "ready" | "off";

export function useLaunchDialog(id: LaunchDialogId, phase: LaunchDialogPhase): boolean {
  const [granted, setGranted] = React.useState(() => launchDialogQueue.isGranted(id));

  React.useEffect(() => {
    const unsubscribe = launchDialogQueue.subscribe(() => setGranted(launchDialogQueue.isGranted(id)));
    // A grant may have landed between first render and this effect.
    setGranted(launchDialogQueue.isGranted(id));
    return unsubscribe;
  }, [id]);

  React.useEffect(() => {
    if (phase === "pending") launchDialogQueue.declare(id);
    else if (phase === "ready") launchDialogQueue.ready(id);
    else launchDialogQueue.withdraw(id);
  }, [id, phase]);

  // Unmounting withdraws: a surface that goes away must not hold the
  // queue (or block it as pending) for the rest of the launch.
  React.useEffect(() => () => launchDialogQueue.withdraw(id), [id]);

  return granted;
}
