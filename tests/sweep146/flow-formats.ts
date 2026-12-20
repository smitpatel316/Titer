/// <reference types="node" />
// Sweep 146 pins (flow Gating-ML + format fuzz): window fd4c2e1f..ce7d2c66.
// FAIL on ce7d2c66, PASS with the sweep-146 fix, by construction:
// the seq-898 Unicode name pattern admitted ":" as a name-start char,
// so <:RectangleGate> / :id canonicalised through a default gating
// namespace into a real gate / gating:id, a:b:c and gating: names were
// silently ignored, and a duplicate __proto__ attribute vanished into
// the Object.prototype setter instead of refusing. The namespace-
// rebinding guards below already pass on the base (seq 924) and pin
// that the QName tightening does not reopen the half-read.
// Run: node --import tsx tests/sweep146/flow-formats.ts
import assert from "node:assert/strict";
import { importGatingMl } from "../../src/flow/gating";

let passed = 0;
function test(name: string, fn: () => void) { fn(); passed++; console.log(`ok   ${name}`); }

const GATING = "http://www.isac-net.org/std/Gating-ML/v2.0/gating";
const DATATYPE = "http://www.isac-net.org/std/Gating-ML/v2.0/datatypes";
const dim =
  `<gating:dimension gating:compensation-ref="uncompensated" gating:min="1" gating:max="2">` +
  `<data-type:fcs-dimension data-type:name="FSC-H"/></gating:dimension>`;

test("leading-colon element name refuses, never canonicalises via default ns", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns="${GATING}" xmlns:gating="${GATING}" ` +
    `xmlns:data-type="${DATATYPE}"><:RectangleGate gating:id="R">${dim}</:RectangleGate></gating:Gating-ML>`;
  assert.throws(() => importGatingMl(xml), /Malformed XML/);
});

test("leading-colon attribute name refuses, never canonicalises to gating:id", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns="${GATING}" xmlns:gating="${GATING}" ` +
    `xmlns:data-type="${DATATYPE}"><gating:RectangleGate :id="R">${dim}</gating:RectangleGate></gating:Gating-ML>`;
  assert.throws(() => importGatingMl(xml), /Malformed XML/);
});

test("multi-colon and trailing-colon names refuse as malformed", () => {
  const head =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="${GATING}" xmlns:data-type="${DATATYPE}">`;
  assert.throws(() => importGatingMl(head + `<a:b:c/></gating:Gating-ML>`), /Malformed XML/);
  assert.throws(
    () => importGatingMl(head + `<gating:/></gating:Gating-ML>`),
    /Malformed XML/,
  );
  assert.throws(
    () =>
      importGatingMl(
        head + `<gating:RectangleGate gating:id="R" a:b:c="v">${dim}</gating:RectangleGate></gating:Gating-ML>`,
      ),
    /Malformed XML/,
  );
});

test("duplicate __proto__ attribute refuses like any duplicate", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="${GATING}" xmlns:data-type="${DATATYPE}">` +
    `<gating:RectangleGate gating:id="R" __proto__="a" __proto__="b">${dim}</gating:RectangleGate></gating:Gating-ML>`;
  assert.throws(() => importGatingMl(xml), /Duplicate attribute "__proto__"/);
});

test("valid Unicode QName/NCName still imports (seq 898 not regressed)", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="${GATING}" xmlns:data-type="${DATATYPE}">` +
    `<données café="oui">notes</données>` +
    `<gating:RectangleGate gating:id="R" gating:name="café" café="1">${dim}</gating:RectangleGate></gating:Gating-ML>`;
  const back = importGatingMl(xml);
  assert.strictEqual(back.populations.find((p) => p.id === "R")?.name, "café");
});

test("seq924 rebinding guards: foreign default ns gate does not import", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns="http://example.invalid" xmlns:gating="${GATING}" ` +
    `xmlns:data-type="${DATATYPE}"><RectangleGate gating:id="R">` +
    `<dimension gating:compensation-ref="uncompensated" gating:min="1" gating:max="2">` +
    `<data-type:fcs-dimension data-type:name="FSC-H"/></dimension></RectangleGate></gating:Gating-ML>`;
  const back = importGatingMl(xml);
  assert.ok(!back.populations.some((p) => p.id === "R"), "foreign-default gate not imported");
});

test("seq924 rebinding guards: foreign-prefixed id does not satisfy gating:id", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="${GATING}" xmlns:x="http://example.invalid" ` +
    `xmlns:data-type="${DATATYPE}"><gating:RectangleGate x:id="R">${dim}</gating:RectangleGate></gating:Gating-ML>`;
  assert.throws(() => importGatingMl(xml), /names no gating:id/);
});

test("seq924 rebinding guards: rebound root refuses", () => {
  const xml =
    `<?xml version="1.0"?><gating:Gating-ML xmlns:gating="http://example.invalid" ` +
    `xmlns:data-type="${DATATYPE}"></gating:Gating-ML>`;
  assert.throws(() => importGatingMl(xml), /no gating:Gating-ML root/);
});

console.log(`sweep146 flow-formats: ${passed} passed`);
