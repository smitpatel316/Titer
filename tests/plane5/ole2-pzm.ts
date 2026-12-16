/// <reference types="node" />
// Pins for Plane Round 5 lane C item 3 (on main): the OLE2 leg of
// legacy Prism .pzm/.pzt files (seq 329/702 remainders).
//
// Assessment (see tests/plane5/ole2-pzm-spec.md for the full spec):
// a minimal OLE2/CFB compound file CAN be synthesized clean-room —
// the container format is a published Microsoft specification — but
// the inner Prism payload format (stream names, record layout) is
// not derivable from the container spec or from anything in this
// repo (no Prism-authored legacy fixture exists, seq 701), and
// guessing it or copying a layout from a non-clean-room source is
// out of bounds. So this lane pins the current loud refusal against
// a structurally valid compound file and specifies the fixture a
// future reader lane needs. No reader is attempted here.
//
// checks.ts (seq 702) already pins magic-only synthetic bytes; the
// delta here is a well-formed compound file (header + FAT +
// directory sectors generated below) refused through the same
// content detection, with the user-facing messages pinned for both
// extensions, plus mutation checks proving the pins are sensitive
// to the content (not the extension).
// Run: `node --import tsx tests/plane5/ole2-pzm.ts`
import { ok, strictEqual } from "node:assert/strict";
import { detectForeignTemplate, foreignTemplateMessage } from "../../src/lib/template";

const ENDOFCHAIN = 0xfffffffe;
const FATSECT = 0xfffffffd;
const FREESECT = 0xffffffff;
const NOSTREAM = 0xffffffff;

/** A minimal valid version-3 compound file built from the published
 *  container layout: a 512-byte header, one directory sector holding
 *  only a Root Entry, and one FAT sector. 1536 bytes total. This is
 *  generated synthetic data — every field is written by this file. */
function buildMinimalCfb(): Uint8Array {
  const bytes = new Uint8Array(1536);
  const view = new DataView(bytes.buffer);
  // Header (512 bytes).
  const magic = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  magic.forEach((b, i) => {
    bytes[i] = b;
  });
  // CLSID (16 bytes) and reserved (6 bytes) stay zero.
  view.setUint16(24, 0x003e, true); // minor version
  view.setUint16(26, 3, true); // major version (512-byte sectors)
  view.setUint16(28, 0xfffe, true); // byte order, little-endian
  view.setUint16(30, 9, true); // sector shift: 2^9 = 512
  view.setUint16(32, 6, true); // mini-sector shift: 2^6 = 64
  view.setUint32(40, 0, true); // number of directory sectors (0 for v3)
  view.setUint32(44, 1, true); // number of FAT sectors
  view.setUint32(48, 0, true); // first directory sector location
  view.setUint32(56, 4096, true); // mini-stream cutoff
  view.setUint32(60, ENDOFCHAIN, true); // first mini-FAT sector (none)
  view.setUint32(64, 0, true); // number of mini-FAT sectors
  view.setUint32(68, ENDOFCHAIN, true); // first DIFAT sector (none)
  view.setUint32(72, 0, true); // number of DIFAT sectors
  view.setUint32(76, 1, true); // DIFAT[0]: the FAT sector is sector 1
  for (let i = 1; i < 109; i++) view.setUint32(76 + i * 4, FREESECT, true);
  // Directory sector (sector 0 at offset 512): one Root Entry, then
  // three empty entries (object type 0, NOSTREAM links).
  const dir = 512;
  const name = "Root Entry";
  for (let i = 0; i < name.length; i++) view.setUint16(dir + i * 2, name.charCodeAt(i), true);
  view.setUint16(dir + name.length * 2, 0, true); // null terminator in the name
  view.setUint16(dir + 64, (name.length + 1) * 2, true); // name length incl. null
  bytes[dir + 66] = 5; // object type: root storage
  bytes[dir + 67] = 1; // color flag: black
  view.setUint32(dir + 68, NOSTREAM, true); // left sibling
  view.setUint32(dir + 72, NOSTREAM, true); // right sibling
  view.setUint32(dir + 76, NOSTREAM, true); // child
  view.setUint32(dir + 116, ENDOFCHAIN, true); // starting sector (empty mini stream)
  // streamSize (offset 120, 8 bytes for v3) stays 0.
  for (let e = 1; e < 4; e++) {
    const at = dir + e * 128 + 68;
    view.setUint32(at, NOSTREAM, true);
    view.setUint32(at + 4, NOSTREAM, true);
    view.setUint32(at + 8, NOSTREAM, true);
  }
  // FAT sector (sector 1 at offset 1024): sector 0 ends the directory
  // chain; sector 1 is the FAT sector itself; the rest are free.
  const fat = 1024;
  view.setUint32(fat, ENDOFCHAIN, true);
  view.setUint32(fat + 4, FATSECT, true);
  for (let i = 2; i < 128; i++) view.setUint32(fat + i * 4, FREESECT, true);
  return bytes;
}

// The generated file is structurally what it claims to be (guards the
// fixture generator itself, so the refusal pins below are about a
// well-formed container, not incidental bytes).
const cfb = buildMinimalCfb();
strictEqual(cfb.length, 1536, "header + directory + FAT sectors");
deepHeaderChecks(cfb);
function deepHeaderChecks(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  deepStrictEqualBytes(b.slice(0, 8), [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], "CFB magic");
  strictEqual(v.getUint16(30, true), 9, "sector shift 9");
  strictEqual(v.getUint32(44, true), 1, "one FAT sector");
  strictEqual(v.getUint32(48, true), 0, "directory chain starts at sector 0");
  strictEqual(v.getUint32(76, true), 1, "DIFAT[0] is the FAT sector");
  strictEqual(v.getUint32(1024, true), ENDOFCHAIN, "directory sector ends chain");
  strictEqual(v.getUint32(1028, true), FATSECT, "FAT sector self-entry");
  strictEqual(b[512 + 66], 5, "Root Entry object type");
}
function deepStrictEqualBytes(actual: Uint8Array, expected: number[], label: string) {
  strictEqual(actual.length, expected.length, label);
  expected.forEach((byte, i) => strictEqual(actual[i], byte, `${label} byte ${i}`));
}

// Refusal: a well-formed OLE2 compound file is a Prism container by
// content, for both extensions, with the re-save remedy named.
strictEqual(detectForeignTemplate(cfb), "prism-container", "valid CFB classified as Prism container");
const pztMessage = foreignTemplateMessage("Legacy.pzt", cfb);
ok(pztMessage !== null, "template refusal message exists");
ok(pztMessage.includes("“Legacy.pzt”"), pztMessage);
ok(pztMessage.includes("GraphPad Prism template"), pztMessage);
ok(pztMessage.includes(".prism file") && pztMessage.includes("Import Prism File"), pztMessage);
const pzmMessage = foreignTemplateMessage("Legacy.pzm", cfb);
ok(pzmMessage !== null, "method refusal message exists");
ok(pzmMessage.includes("“Legacy.pzm”"), pzmMessage);
ok(pzmMessage.includes("GraphPad Prism method"), pzmMessage);
ok(pzmMessage.includes(".prism file") && pzmMessage.includes("Import Prism File"), pzmMessage);

// Mutations: detection follows content, never the extension alone.
const corrupted = new Uint8Array(cfb);
corrupted[0] = 0x00; // break the magic
strictEqual(
  detectForeignTemplate(corrupted),
  "not-titer",
  "broken magic is no longer a container (still refused, hedged wording)",
);
ok(foreignTemplateMessage("Legacy.pzt", corrupted) !== null, "mutation still refuses loudly");
strictEqual(
  detectForeignTemplate(cfb.slice(0, 8)),
  "prism-container",
  "magic alone still sniffs as a container (current detection level, honestly pinned)",
);
// A Titer envelope is never foreign, whatever its name.
strictEqual(detectForeignTemplate(new TextEncoder().encode('{"app":"titer","project":{}}')), null);

console.log("plane5/ole2-pzm: all pins pass");
