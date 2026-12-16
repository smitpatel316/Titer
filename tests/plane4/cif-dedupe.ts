// Lane B CIF dedupe pins (plane4/cif-dedupe, stacked on #155):
// src/lib/competing-risks-cif.ts is the ONE canonical Aalen–Johansen
// implementation. #145's engine (src/stats/survival/competing-risks.ts,
// still on its own branch) carries a private copy `cifAtLastEvent`;
// this pin proves the canonical `cumulativeIncidenceAtLastEvent`
// reproduces it on the shared hand oracle and on seeded random inputs,
// so #145's integration step is a deletion, not a re-derivation.
//
// Run standalone: node --import tsx tests/plane4/cif-dedupe.ts

import {
  cumulativeIncidence,
  cumulativeIncidenceAtLastEvent,
  type CifObservation,
} from "../../src/lib/competing-risks-cif";

let failures = 0;
let total = 0;
function check(name: string, cond: boolean, detail = ""): void {
  total++;
  if (cond) console.log(`ok   ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const close = (a: number, b: number, eps = 1e-12) => Math.abs(a - b) < eps;

// #145's private recurrence, transcribed verbatim from
// origin/plane2/format-remainders:src/stats/survival/competing-risks.ts
// `cifAtLastEvent(subjects, causes)` (filter-counting form).
function engineCifAtLastEvent(subjects: { time: number; status: number }[], causes: number[]): Map<number, number> {
  const cif = new Map<number, number>(causes.map((k) => [k, 0]));
  const eventTimes = [...new Set(subjects.filter((s) => s.status > 0).map((s) => s.time))].sort((a, b) => a - b);
  let survival = 1;
  for (const t of eventTimes) {
    const atRisk = subjects.filter((s) => s.time >= t).length;
    if (atRisk === 0) break;
    for (const k of causes) {
      const d = subjects.filter((s) => s.time === t && s.status === k).length;
      if (d > 0) cif.set(k, (cif.get(k) ?? 0) + (survival * d) / atRisk);
    }
    const dAll = subjects.filter((s) => s.time === t && s.status > 0).length;
    survival *= 1 - dAll / atRisk;
  }
  return cif;
}

const oracle: CifObservation[] = [
  { t: 1, status: 1 }, { t: 2, status: 2 }, { t: 3, status: 1 }, { t: 4, status: 0 },
  { t: 5, status: 2 }, { t: 6, status: 1 }, { t: 7, status: 0 }, { t: 8, status: 0 },
];

// Shared hand oracle (both PRs): CIF1 = 0.40625, CIF2 = 0.28125.
{
  const finals = cumulativeIncidenceAtLastEvent(oracle);
  check("oracle: canonical finals CIF1=0.40625 CIF2=0.28125", close(finals.get(1) ?? -1, 0.40625) && close(finals.get(2) ?? -1, 0.28125));
  const engine = engineCifAtLastEvent(oracle.map((o) => ({ time: o.t, status: o.status })), [1, 2]);
  check("oracle: #145 engine copy agrees (0.40625/0.28125)", close(engine.get(1) ?? -1, 0.40625) && close(engine.get(2) ?? -1, 0.28125));
  const full = cumulativeIncidence(oracle);
  check("oracle: helper = full-curve finals", close(finals.get(1) ?? -1, full.cif[0].at(-1) ?? -1) && close(finals.get(2) ?? -1, full.cif[1].at(-1) ?? -1));
}

// #155's other pins, restated through the helper.
{
  const ties: CifObservation[] = [
    { t: 2, status: 1 }, { t: 2, status: 2 }, { t: 2, status: 0 }, { t: 5, status: 1 }, { t: 5, status: 2 },
  ];
  const f = cumulativeIncidenceAtLastEvent(ties);
  check("ties: CIF1=CIF2=0.5", close(f.get(1) ?? -1, 0.5) && close(f.get(2) ?? -1, 0.5));

  const single: CifObservation[] = [
    { t: 1, status: 1 }, { t: 2, status: 0 }, { t: 3, status: 1 }, { t: 4, status: 1 }, { t: 6, status: 0 },
  ];
  const s = cumulativeIncidenceAtLastEvent(single);
  check("single cause: CIF = 1-KM", close(s.get(1) ?? -1, 1 - 0.8 * (2 / 3) * (1 / 2)));

  // Engine per-group semantics: table-wide cause union, absent cause 0;
  // all-censored group 0s (the engine notes it, never errors).
  const group = cumulativeIncidenceAtLastEvent([{ t: 1, status: 2 }, { t: 3, status: 0 }], [1, 2]);
  check("group: absent cause reads 0", (group.get(1) ?? -1) === 0 && close(group.get(2) ?? -1, 0.5));
  const censored = cumulativeIncidenceAtLastEvent([{ t: 1, status: 0 }, { t: 2, status: 0 }], [1, 2]);
  check("group: all-censored reads 0s", (censored.get(1) ?? -1) === 0 && (censored.get(2) ?? -1) === 0);

  // Loud edges still loud through the helper.
  let threw = false;
  try {
    cumulativeIncidenceAtLastEvent([{ t: 1, status: -1 }], [1]);
  } catch {
    threw = true;
  }
  check("loud: negative status throws", threw);
}

// Equivalence sweep: canonical vs #145 transcription on seeded random
// inputs (ties forced by small integer times). Any drift > 1e-12 fails.
{
  let seed = 123456789;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  let maxDiff = 0;
  let sets = 0;
  for (let trial = 0; trial < 200; trial++) {
    const n = 1 + Math.floor(rand() * 24);
    const obs: CifObservation[] = Array.from({ length: n }, () => ({
      t: 1 + Math.floor(rand() * 8),
      status: Math.floor(rand() * 4), // 0 censored, 1..3 causes
    }));
    const causes = [...new Set(obs.filter((o) => o.status > 0).map((o) => o.status))].sort((a, b) => a - b);
    const union = [1, 2, 3];
    const canonical = cumulativeIncidenceAtLastEvent(obs, union);
    const engine = engineCifAtLastEvent(obs.map((o) => ({ time: o.t, status: o.status })), union);
    for (const k of union) {
      const d = Math.abs((canonical.get(k) ?? 0) - (engine.get(k) ?? 0));
      if (d > maxDiff) maxDiff = d;
    }
    void causes;
    sets++;
  }
  check(`equivalence: canonical == #145 recurrence on ${sets} seeded sets (max diff ${maxDiff})`, maxDiff < 1e-12);
}

console.log(`\n${total - failures}/${total} checks pass`);
if (failures) process.exit(1);
