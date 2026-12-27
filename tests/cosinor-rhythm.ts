import assert from "node:assert/strict";
import { fitCosinor, parseCosinorPoints } from "../src/stats/xy/cosinor-rhythm";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("noiseless 24h cosines recover exact MESOR, amplitude, and peakTime (6h and 18h)", () => {
  const ts = [0, 3, 6, 9, 12, 15, 18, 21];
  const r6 = fitCosinor({
    points: ts.map((time) => ({
      time,
      value: 10 + 5 * Math.cos((2 * Math.PI * (time - 6)) / 24),
    })),
    period: 24,
  });
  assert.ok(r6.ok);
  assert.ok(Math.abs(r6.mesor - 10) < 1e-10);
  assert.ok(Math.abs(r6.amplitude - 5) < 1e-10);
  assert.ok(Math.abs(r6.peakTime - 6) < 1e-10);
  assert.ok(Math.abs(r6.r2 - 1) < 1e-10);

  const r18 = fitCosinor({
    points: ts.map((time) => ({
      time,
      value: 10 + 5 * Math.cos((2 * Math.PI * (time - 18)) / 24),
    })),
    period: 24,
  });
  assert.ok(r18.ok);
  assert.ok(Math.abs(r18.peakTime - 18) < 1e-10);
});

check("noisy circadian rhythm gives p<0.001; flat series gives p>0.2", () => {
  const ts = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
  const sig = fitCosinor({
    points: ts.map((time, i) => ({
      time,
      value: 10 + 5 * Math.cos((2 * Math.PI * (time - 6)) / 24) + (i % 2 === 0 ? 0.3 : -0.3),
    })),
  });
  assert.ok(sig.ok);
  assert.ok(sig.pRhythm < 0.001);
  assert.ok(sig.mesorCi[0] < 10 && 10 < sig.mesorCi[1]);
  assert.ok(sig.amplitudeCi[0] < 5 && 5 < sig.amplitudeCi[1]);

  const flat = fitCosinor({
    points: ts.map((time, i) => ({ time, value: 10 + (i % 2 === 0 ? 1 : -1) })),
  });
  assert.ok(flat.ok);
  assert.ok(flat.pRhythm > 0.2);
});

check("rejects <4 points, period<=0, degenerate sampling, and blank inputs", () => {
  assert.equal(parseCosinorPoints("0, 1\n6, 2\n12, 3").ok, false);
  assert.equal(parseCosinorPoints("0, 1\n6, \n12, 3\n18, 4").ok, false);
  assert.equal(
    fitCosinor({
      points: [
        { time: 0, value: 1 },
        { time: 6, value: 2 },
        { time: 12, value: 3 },
        { time: 18, value: 4 },
      ],
      period: 0,
    }).ok,
    false,
  );
  assert.equal(
    fitCosinor({
      points: [
        { time: 0, value: 1 },
        { time: 24, value: 2 },
        { time: 48, value: 3 },
        { time: 72, value: 4 },
      ],
      period: 24,
    }).ok,
    false,
  );
});

console.log(`cosinor-rhythm: ${passed} passed`);
