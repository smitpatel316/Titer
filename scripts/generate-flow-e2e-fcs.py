#!/usr/bin/env python3
"""Generate the mock Fortessa compensation FCS fixture for headless E2E.

No public Fortessa + compensation-controls dataset was usable in-repo,
so this synthesizes one with KNOWN ground truth (never Mansi's files):
10,000 events, FSC-A/SSC-A/FITC-A/PE-A/APC-A, four populations
(double-negative 40%, FITC+ 30%, PE+ 20%, APC+ 10%), lognormal
clusters (sigma 0.25), and a $SPILLOVER matrix applied as
observed = true x S (the convention src/flow/compensation.ts inverts).
Deterministic: seed 20261216 regenerates the file byte for byte.

Usage: python3 scripts/generate-flow-e2e-fcs.py [out.fcs]
Default out: tests/testdata/flow/fortessa-mock-comp.fcs
Residual gap: synthetic data cannot prove real-instrument quirks
(Fortessa detector noise, bead/comp-control acquisition, $PnV gains).
"""
import math
import random
import struct
import sys

PARAMS = ["FSC-A", "SSC-A", "FITC-A", "PE-A", "APC-A"]
FLUORS = ["FITC-A", "PE-A", "APC-A"]
# S[source][detector]: FITC spills 15% into PE, 2% into APC; PE 8%
# into FITC, 10% into APC; APC 1% into FITC, 3% into PE. Diagonal 1.
SPILL = [
    [1.0, 0.15, 0.02],
    [0.08, 1.0, 0.10],
    [0.01, 0.03, 1.0],
]
# (count, true medians FITC/PE/APC)
POPULATIONS = [
    (4000, (100.0, 100.0, 100.0)),      # double/triple negative 40%
    (3000, (10000.0, 100.0, 100.0)),    # FITC+ 30%
    (2000, (100.0, 8000.0, 100.0)),     # PE+ 20%
    (1000, (100.0, 100.0, 12000.0)),    # APC+ 10%
]
SIGMA = 0.25


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else "tests/testdata/flow/fortessa-mock-comp.fcs"
    rng = random.Random(20261216)
    events = []
    for count, medians in POPULATIONS:
        for _ in range(count):
            true = [m * math.exp(SIGMA * rng.gauss(0, 1)) for m in medians]
            observed = [sum(true[j] * SPILL[j][i] for j in range(3)) for i in range(3)]
            fsc = 50000 * math.exp(0.25 * rng.gauss(0, 1))
            ssc = 20000 * math.exp(0.3 * rng.gauss(0, 1))
            events.append([fsc, ssc, *observed])
    rng.shuffle(events)
    data = b"".join(struct.pack("<5f", *e) for e in events)

    spill = "3," + ",".join(FLUORS) + "," + ",".join(str(v) for row in SPILL for v in row)
    keywords = [
        ("$BEGINANALYSIS", "0"), ("$ENDANALYSIS", "0"),
        ("$BYTEORD", "1,2,3,4"), ("$DATATYPE", "F"), ("$MODE", "L"),
        ("$PAR", str(len(PARAMS))), ("$TOT", str(len(events))),
        ("$CYT", "BD LSRFortessa (mock)"), ("$FIL", "fortessa-mock-comp.fcs"),
        ("$SPILLOVER", spill),
    ]
    for i, name in enumerate(PARAMS, 1):
        keywords += [(f"$P{i}N", name), (f"$P{i}B", "32"), (f"$P{i}R", "262144")]
    # Offsets are fixed-width patched after layout is known.
    def build(begin_data: int, end_data: int) -> bytes:
        kw = [("$BEGINDATA", str(begin_data)), ("$ENDDATA", str(end_data))] + keywords
        text = "/" + "/".join(f"{k}/{v}" for k, v in kw) + "/"
        return text.encode("ascii")
    header_len = 58
    text = build(0, 0)
    # Iterate: offset digit counts change TEXT length.
    for _ in range(4):
        begin = header_len + len(text)
        end = begin + len(data) - 1
        new = build(begin, end)
        if len(new) == len(text):
            text = new
            break
        text = new
    begin = header_len + len(text)
    end = begin + len(data) - 1
    header = (
        f"FCS3.1    {header_len:>8}{begin - 1:>8}{begin:>8}{end:>8}       0       0"
    ).encode("ascii")
    assert len(header) == header_len, len(header)
    with open(out, "wb") as f:
        f.write(header + text + data)
    print(f"wrote {out}: {len(events)} events, {len(header) + len(text) + len(data)} bytes")


if __name__ == "__main__":
    main()
