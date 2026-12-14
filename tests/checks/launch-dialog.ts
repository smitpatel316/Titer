/// <reference types="node" />
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { CheckRegistrar } from "./types";

// ── Launch dialog queue (seq 693) ───────────────────────────────────────

export function registerLaunchDialogChecks(check: CheckRegistrar): void {
  check("launch dialog queue (seq 693): priority order, one at a time", async () => {
    const { LaunchDialogQueue, LAUNCH_DIALOG_PRIORITY } = await import("../../src/lib/launch-dialog-queue");
    deepStrictEqual(
      [...LAUNCH_DIALOG_PRIORITY],
      ["backup-recovery", "crash-report", "feedback-consent", "welcome", "startup-guide", "whats-new", "update"],
      "recovery first, update last",
    );
    const q = new LaunchDialogQueue({ schedule: (fn) => fn() });
    for (const id of LAUNCH_DIALOG_PRIORITY) q.declare(id);
    for (const id of [...LAUNCH_DIALOG_PRIORITY].reverse()) q.ready(id);
    const shown: string[] = [];
    let active = q.activeId();
    while (active) {
      shown.push(active);
      q.release(active);
      active = q.activeId();
    }
    deepStrictEqual(shown, [...LAUNCH_DIALOG_PRIORITY], "presented strictly in priority order, one at a time");
  });

  check("launch dialog queue (seq 693): pending higher priority blocks, withdraw unblocks, no preemption", async () => {
    const { LaunchDialogQueue } = await import("../../src/lib/launch-dialog-queue");
    const q = new LaunchDialogQueue({ schedule: (fn) => fn() });
    q.declare("feedback-consent");
    q.ready("whats-new");
    strictEqual(q.activeId(), null, "What's New waits while consent is still deciding");
    q.withdraw("feedback-consent");
    strictEqual(q.activeId(), "whats-new", "consent deciding not to show unblocks What's New");
    q.ready("backup-recovery");
    strictEqual(q.activeId(), "whats-new", "recovery queues behind the open dialog instead of preempting it");
    q.release("whats-new");
    strictEqual(q.activeId(), "backup-recovery", "recovery is next once What's New closes");
    q.withdraw("backup-recovery");
    strictEqual(q.activeId(), null, "withdrawing the active dialog releases the queue");
  });

  check("launch dialog queue (seq 693): same-tick declarations win priority; stale pending expires", async () => {
    const { LaunchDialogQueue } = await import("../../src/lib/launch-dialog-queue");
    const q = new LaunchDialogQueue();
    q.ready("whats-new");
    q.declare("feedback-consent");
    q.ready("feedback-consent");
    await null;
    strictEqual(q.activeId(), "feedback-consent", "consent declared in the same tick still goes first");
    q.release("feedback-consent");
    await null;
    strictEqual(q.activeId(), "whats-new");

    let now = 0;
    const timers: (() => void)[] = [];
    const q2 = new LaunchDialogQueue({
      schedule: (fn) => fn(),
      now: () => now,
      pendingTimeoutMs: 1000,
      setTimer: (fn) => {
        timers.push(fn);
        return timers.length;
      },
      clearTimer: () => {},
    });
    q2.declare("crash-report");
    q2.ready("whats-new");
    strictEqual(q2.activeId(), null, "crash report pending blocks What's New");
    now = 1001;
    for (const fn of timers.splice(0)) fn();
    strictEqual(q2.activeId(), "whats-new", "expired pending stops blocking");
    q2.ready("crash-report");
    strictEqual(q2.activeId(), "whats-new");
    q2.release("whats-new");
    strictEqual(q2.activeId(), "crash-report", "late crash report shows after, not never");
  });

  check("launch dialog queue (seq 693): every auto-show surface goes through the queue", () => {
    const whatsNew = readFileSync("src/components/whats-new-dialog.tsx", "utf8");
    const consent = readFileSync("src/components/feedback-consent-dialog.tsx", "utf8");
    const crash = readFileSync("src/components/crash-report-dialog.tsx", "utf8");
    const useDocument = readFileSync("src/store/use-document.ts", "utf8");
    const updates = readFileSync("src/updates.ts", "utf8");
    ok(whatsNew.includes('useLaunchDialog("whats-new"'), "What's New auto-show is queued");
    ok(consent.includes('useLaunchDialog("feedback-consent"'), "feedback consent is queued");
    ok(crash.includes('useLaunchDialog("crash-report"'), "crash report is queued");
    ok(useDocument.includes('useLaunchDialog("welcome"'), "Welcome auto-show is queued");
    ok(useDocument.includes('useLaunchDialog("startup-guide"'), "startup guide auto-show is queued");
    ok(useDocument.includes('useLaunchDialog("backup-recovery"'), "backup recovery is queued");
    ok(updates.includes("launchTurn"), "the launch update prompt takes a queue turn");
    ok(!consent.includes("onClose"), "consent still has no dismiss path");
  });

  check("launch dialog queue (seq 693): manual Welcome/guide opens are not converted to queued auto-shows", () => {
    const useDocument = readFileSync("src/store/use-document.ts", "utf8");
    ok(
      useDocument.split("welcomeAutoSuppressed.current = true").length - 1 >= 2,
      "openWelcome and openGuide both suppress the Welcome auto-show",
    );
    ok(useDocument.includes("guideAutoSuppressed.current = true"), "openGuide suppresses the guide auto-show");
    ok(
      /if \(welcomeAutoSuppressed\.current\) \{\s*setWelcomePhase\("off"\);\s*return;\s*\}/.test(useDocument),
      "Welcome decision settles phase off when manually opened",
    );
    ok(
      /if \(guideAutoSuppressed\.current\) \{\s*guideDecided\.current = true;\s*setGuidePhase\("off"\);\s*return;\s*\}/.test(
        useDocument,
      ),
      "guide decision settles phase off when manually opened",
    );
  });

  check("launch dialog queue (seq 693): backup identity mismatch settles the pending phase", () => {
    const useDocument = readFileSync("src/store/use-document.ts", "utf8");
    ok(
      /if \(backupTargetRef\.current\.identity !== backupId\) \{\s*settleBackupPhaseOff\(\);\s*return;\s*\}/.test(
        useDocument,
      ),
      "backup mismatch settles phase off via the guarded helper",
    );
    ok(
      !useDocument.includes("if (backupTargetRef.current.identity !== backupId) return;"),
      "no bare mismatch return leaves the phase pending",
    );
  });
}
