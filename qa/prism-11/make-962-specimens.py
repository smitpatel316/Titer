#!/usr/bin/env python3
"""Generate seq962 PCFFGRA4 acceptance specimens from a synthetic seq701 capture.

Clean-room: input is a file Prism 11.2 wrote from synthetic data
(qa/prism-11/seq701/). Outputs are experiment inputs for real Prism 11
acceptance testing only — Titer never writes these. Do not commit outputs.

Variants (open each in Prism 11.2, record open/graph/compute outcome):
  A sheet-json-only   graph sheet.json present, data.bin removed
  B patched-title     data.bin title bytes patched same-length (Data 1 -> Data 9)
  C patched-uuid      data.bin internal UUID (offset 150) replaced, same length
  D transplant        data.bin from another capture's auto graph, sheet unchanged
"""
import argparse
import pathlib
import re
import zipfile

UUID_RE = re.compile(rb"[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}")


def graph_entries(z):
    return [n for n in z.namelist() if n.startswith("graphs/") and n.endswith("/data.bin")]


def write_variant(src, out, mutate):
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            data = mutate(item.filename, data)
            if data is not None:
                zout.writestr(item, data)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="qa/prism-11/seq701/seq701-ttest-unpaired.prism")
    ap.add_argument("--donor", default="qa/prism-11/seq701/seq701-anova-twoway.prism")
    ap.add_argument("--out", default="/tmp/prism-962-specimens")
    args = ap.parse_args()
    out = pathlib.Path(args.out)
    # Never let a variant path alias an input: opening the output
    # truncates it before the input is read (CodeRabbit #498).
    for name in ("A-sheet-json-only", "B-patched-title", "C-patched-uuid", "D-transplant"):
        variant = out / f"962-{name}.prism"
        for label, given in (("--src", args.src), ("--donor", args.donor)):
            src_path = pathlib.Path(given)
            same = variant.resolve() == src_path.resolve()
            if not same and variant.exists() and src_path.exists():
                same = variant.samefile(src_path)
            if same:
                ap.error(f"output {variant} aliases {label} {given}; choose a different --out")
    out.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(args.src) as z:
        target = graph_entries(z)[0]
        blob = z.read(target)
    with zipfile.ZipFile(args.donor) as z:
        donor_blob = z.read(graph_entries(z)[0])
    assert blob[:8] == b"PCFFGRA4" and donor_blob[:8] == b"PCFFGRA4"
    m = UUID_RE.search(blob)
    assert m and m.start() == 150, f"internal UUID offset {m and m.start()}"
    assert b"Data 1" in blob

    variants = {
        "A-sheet-json-only": lambda n, d: None if n == target else d,
        "B-patched-title": lambda n, d: d.replace(b"Data 1", b"Data 9", 1) if n == target else d,
        "C-patched-uuid": lambda n, d: (
            d[:150] + b"11111111-2222-4333-8444-555555555555" + d[186:] if n == target else d
        ),
        "D-transplant": lambda n, d: donor_blob if n == target else d,
    }
    for name, mutate in variants.items():
        path = out / f"962-{name}.prism"
        write_variant(args.src, path, mutate)
        print(path)
    print(f"target graph entry: {target}; internal UUID: {m.group().decode()}")


if __name__ == "__main__":
    main()
