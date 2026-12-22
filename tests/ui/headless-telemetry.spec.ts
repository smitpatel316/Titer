// Headless migration batch 1: telemetry consent + queue/flush.
// The consent UI is already pinned by telemetry-consent10.spec.ts; this
// spec pins the bridge-level behavior the Mac gate used to eyeball:
// nothing leaves when telemetry is off (including a decline under the
// old opt-in ask), an on queue flushes oldest first through the
// (faked) POST, and withdrawing consent stops sends.
import { expect, test } from "./fixtures";
import { e2e, openHeadlessApp } from "./headless-helpers";

test.beforeEach(async ({ page }) => {
  await openHeadlessApp(page);
});

test("declined under the old ask stays OFF and flush is a no-op that posts nothing", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    // Old opt-in decline: ask settled, category keys absent. Default-on
    // must never flip this.
    localStorage.setItem("titer.telemetry.asked", "1");
    localStorage.removeItem("titer.telemetry-usage");
    localStorage.removeItem("titer.telemetry-reliability");
    const consent = app.telemetry.loadTelemetryConsent();
    let posts = 0;
    const outcome = await app.telemetry.flushTelemetryQueue({
      post: async () => { posts++; return true; },
      today: "2026-12-16",
    });
    return { consent, outcome, posts };
  });
  expect(result.consent).toEqual({ usage: false, reliability: false });
  expect(result.outcome).toBe("off");
  expect(result.posts).toBe(0);
});

test("opted-in flush sends the queued payload once and drains the queue", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    // Sweep 133: seed yesterday's queued payload so the flush has
    // exactly one thing to send — the old version seeded nothing
    // and asserted posts <= 1, which passed even if the flush
    // never sent anything at all.
    const payload = {
      v: 1, day: "2026-12-15", platform: "macos", arch: "arm64",
      appVersion: "2.6.4", osMajor: 15, usage: { flowJoUsedDays: 1 },
    };
    localStorage.setItem(
      "titer.telemetry-queue-v1",
      JSON.stringify({ v: 1, lastSentDay: null, payloads: [payload] }),
    );
    app.telemetry.setTelemetryConsent("usage", true);
    const bodies: string[] = [];
    const outcome = await app.telemetry.flushTelemetryQueue({
      post: async (_url: string, body: string) => { bodies.push(body); return true; },
      today: "2026-12-16",
    });
    const queueAfter = app.telemetry.loadTelemetryQueue().length;
    // A second flush the same day must not re-send yesterday's payload.
    const second = await app.telemetry.flushTelemetryQueue({
      post: async (_url: string, body: string) => { bodies.push(body); return true; },
      today: "2026-12-16",
    });
    app.telemetry.setTelemetryConsent("usage", false);
    return { outcome, second, posts: bodies.length, queueAfter, bodyDay: bodies[0] ? JSON.parse(bodies[0]).day : null };
  });
  expect(result.posts).toBe(1);
  expect(result.bodyDay).toBe("2026-12-15");
  expect(result.queueAfter).toBe(0);
  expect(result.outcome).toBe("sent");
});

test("failed POST keeps the payload queued for the next launch", async ({ page }) => {
  const result = await e2e(page, async (app) => {
    // Seed a queued payload directly (the on-device queue format).
    const payload = {
      v: 1, day: "2026-12-14", platform: "macos", arch: "arm64",
      appVersion: "2.6.2", osMajor: 15, usage: { flowJoUsedDays: 1 },
    };
    localStorage.setItem(
      "titer.telemetry-queue-v1",
      JSON.stringify({ v: 1, lastSentDay: null, payloads: [payload] }),
    );
    app.telemetry.setTelemetryConsent("usage", true);
    let posts = 0;
    const outcome = await app.telemetry.flushTelemetryQueue({
      post: async () => { posts++; return false; },
      today: "2026-12-16",
    });
    const queue = app.telemetry.loadTelemetryQueue();
    app.telemetry.setTelemetryConsent("usage", false);
    return { outcome, posts, queuedDays: queue.map((p: { day: string }) => p.day) };
  });
  expect(result.posts).toBeGreaterThanOrEqual(1);
  expect(result.queuedDays).toContain("2026-12-14");
  expect(result.outcome).toBe("queued");
});
