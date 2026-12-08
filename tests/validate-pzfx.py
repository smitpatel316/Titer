#!/usr/bin/env python3
"""Validate one .pzfx document (read from stdin) against the Prism 8 Mac XSD.

Usage:  python3 tests/validate-pzfx.py <stripped-xsd-path> < input.pzfx

Prints two lines on stdout:
  MECHANISM <lxml|xmllint|schema-error|none>
  RESULT <VALID|INVALID|SCHEMA_ERROR>
followed by the validator's error text (if any).

Exit code: 0 = valid, 1 = invalid, 2 = no validator available,
3 = the schema itself did not compile (seq 605).

Why two validators: this box has Python lxml; the Mac ships /usr/bin/xmllint
and may or may not have lxml (Homebrew python3.14 ships lxml 6, whose
stricter libxml2 refuses to parse this XSD at all). lxml runs first when
importable; any lxml failure falls back to xmllint rather than reporting
INVALID. The XSD must be the namespace-stripped copy
(tests/testdata/Prism8XMLSchema-stripped.xsd): the shipped XSD declares
targetNamespace="http://graphpad.com/prism/Prism.htm", but Prism's own
.pzfx files carry no namespace at all, so strict validation against the
shipped XSD fails every file — including Prism's own. The stripped copy
keeps the same content model with the namespace removed.

Seq 605 — a schema that will not compile is NOT an invalid export.
libxml2 >= 2.14 rejects complex type d in this XSD as a non-deterministic
content model (its ##targetNamespace wildcard re-matches the named
elements of its FormattedText base), so under lxml 6 the schema parse
itself raises. That used to collapse into "MECHANISM none / RESULT
INVALID" (or a silent structural fallback in the TS harness), and all 17
W6/W15 validations failed while reporting the exports invalid. The schema
parse is therefore a separate step: if it fails under lxml, xmllint gets
a say (it may accept the schema — the Mac's 2.9.13 does), and only if no
validator can compile the schema do we report SCHEMA_ERROR (exit 3).
A malformed document, by contrast, is still an invalid export (exit 1):
it is the file's fault, not the schema's.
"""

import subprocess
import sys

# Fragments of xmllint stderr that mean the SCHEMA failed to compile, as
# opposed to the DOCUMENT failing validation ("Schemas validity error").
# Kept narrow on purpose: a validity error must never read as a schema
# error, or a genuinely invalid export would be misreported the other way.
SCHEMA_ERROR_MARKERS = (
    "schemas parser error",
    "failed to compile",
    "not determinist",
    "non-deterministic",
    "failed to parse the xml resource",
    "failed to load external entity",
    "failed to load the schema",
)


def _looks_like_schema_error(stderr_text: str) -> bool:
    lowered = stderr_text.lower()
    return any(marker in lowered for marker in SCHEMA_ERROR_MARKERS)


def _run_xmllint(xsd_path, xml_bytes):
    """Run xmllint --schema once. Returns (returncode, stderr) or None if
    xmllint is missing / timed out."""
    try:
        proc = subprocess.run(
            ["xmllint", "--noout", "--schema", xsd_path, "-"],
            input=xml_bytes,
            capture_output=True,
            timeout=60,
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    return proc.returncode, proc.stderr.decode("utf-8", "replace")


def _report_xmllint(xsd_path, xml_bytes, schema_error=None):
    """Validate via xmllint (second opinion after lxml, or the only
    validator when lxml is absent). `schema_error` is the lxml schema
    failure that brought us here, if any — it is what we report when
    xmllint cannot settle the question either."""
    verdict = _run_xmllint(xsd_path, xml_bytes)
    if verdict is None:
        if schema_error is not None:
            # lxml rejected the schema and there is no second opinion:
            # say so, instead of calling the export invalid.
            print("MECHANISM schema-error")
            print("RESULT SCHEMA_ERROR")
            print(schema_error)
            return 3
        print("MECHANISM none")
        print("RESULT INVALID")
        return 2
    returncode, err = verdict
    if returncode == 0:
        print("MECHANISM xmllint")
        print("RESULT VALID")
        return 0
    if _looks_like_schema_error(err):
        print("MECHANISM schema-error")
        print("RESULT SCHEMA_ERROR")
        print(err)
        return 3
    print("MECHANISM xmllint")
    print("RESULT INVALID")
    print(err)
    return 1


def main() -> int:
    if len(sys.argv) != 2:
        print("usage: validate-pzfx.py <xsd-path>", file=sys.stderr)
        return 2
    xsd_path = sys.argv[1]
    xml_bytes = sys.stdin.buffer.read()

    # 1. lxml (this box).
    try:
        from lxml import etree
    except ImportError:
        # No lxml at all: xmllint is the only validator.
        return _report_xmllint(xsd_path, xml_bytes)

    # Compile the schema on its own, before touching the document.
    try:
        schema = etree.XMLSchema(etree.parse(xsd_path))
    except Exception as exc:
        # The schema itself is broken under this lxml — e.g. libxml2
        # >= 2.14 rejecting complex type d as non-deterministic. Do NOT
        # report the export invalid: ask xmllint, which may accept it.
        print(
            f"lxml cannot compile the schema ({type(exc).__name__}: {exc}); falling back to xmllint",
            file=sys.stderr,
        )
        return _report_xmllint(xsd_path, xml_bytes, schema_error=str(exc))

    # The schema compiled; now the document. A malformed document is an
    # invalid export, not a schema problem — report it as such instead
    # of falling through to xmllint.
    try:
        doc = etree.fromstring(xml_bytes)
    except Exception as exc:
        print("MECHANISM lxml")
        print("RESULT INVALID")
        print(f"document is not well-formed XML ({type(exc).__name__}: {exc})")
        return 1

    print("MECHANISM lxml")
    if schema.validate(doc):
        print("RESULT VALID")
        return 0
    print("RESULT INVALID")
    print(str(schema.error_log))
    return 1


if __name__ == "__main__":
    sys.exit(main())
