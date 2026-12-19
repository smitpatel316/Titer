// FlowJo track, seq 707: the FlowJo v10 `.wsp` workspace READER.
//
// The writer (`src/flow/workspace.ts`) has existed since F3; this is the
// other direction — bring a real FlowJo workspace into Titer: samples
// (DataSet uri, Keywords), the per-sample spillover matrix, per-parameter
// transforms, and the population/gate tree, as `FlowSampleRef`s the
// project can hold. Event data is NOT in a .wsp — the caller imports
// each sample's FCS file (sourcePath) into the store as usual, then
// applies compensation/transforms/gates from the reference.
//
// Coordinate spaces (the trap the real-data lane proved): gate geometry
// in a .wsp is DATA space (compensated-linear), while Titer predicates
// live in readable (compensated + display-transformed) space — so every
// gate coordinate is forward-transformed through its parameter's
// transform on the way in, exactly inverting the writer.
//
// Transforms: logicle / linear / fasinh (arcsinh) / log map directly.
// FlowJo's legacy `biex` (neg/width/pos, e.g. width=-100, pos=4.4185)
// is the same biexponential family: it maps to logicle with
// T=maxRange, M=pos, A=neg, W=log10(-width)/2 (width -10 → W 0.5, the
// FlowJo default; -100 → W 1). Checked against FlowKit's
// WSPBiexTransform LUT: agreement to ~1e-3 of display scale (the LUT
// is 4096-point and clamps below zero, logicle does not) — a warning
// records the approximation, never a silent rewrite. Comp-prefixed
// transform/dimension names (Comp-CD4, Comp1-CD4, …) resolve to the
// bare parameter when the sample's matrix prefix matches.
//
// Gates: RectangleGate (1-D → range, 2-D closed → rect, 2-D open →
// boolean AND of ranges, since ±Infinity bounds cannot persist),
// PolygonGate, EllipsoidGate (→ ellipse via the covariance
// eigen-decomposition), QuadrantGate (divider + Quadrant position →
// quadrant), And/Or/NotNode booleans (Dependents are slash paths from
// the sample root). Anything unrecognised is skipped with a warning —
// a population whose gate cannot be read keeps its place in the tree
// (predicate-less) so children and counts still line up.

import type {
  FlowCompensationRef,
  FlowParameterMeta,
  FlowPopulationPredicate,
  FlowPopulationRef,
  FlowSampleRef,
  FlowTransformRef,
} from "./sample";
import {
  FLOW_TRANSFORM_CONVENTION_CURRENT,
  applyTransformValue,
  resolveTransform,
  type ResolvedFlowTransform,
} from "./transforms";

/** One sample read from a workspace: the reference plus the population
 *  counts FlowJo stored (by population id), when present. */
export interface ParsedWorkspaceSample {
  sample: FlowSampleRef;
  counts: Record<string, number>;
}

export interface ParseFlowWorkspaceResult {
  /** The Workspace `version` attribute (e.g. "20.0"), when present. */
  version?: string;
  /** The Workspace `flowJoVersion` attribute, when present. */
  flowJoVersion?: string;
  samples: ParsedWorkspaceSample[];
  /** Non-fatal notes: approximated transforms, skipped gates, … */
  warnings: string[];
}

// ── Minimal XML parser (no DOM in node tests; namespaces by local name) ──

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const localName = (name: string): string => name.split(":").pop() ?? name;

function unescapeXml(s: string): string {
  // A numeric reference past U+10FFFF (or a lone surrogate) is refused
  // with the parser's own error — String.fromCodePoint would throw a
  // raw RangeError that reads as an unhandled crash, not a bad file.
  // (Sweep-127 integration: flow-wsp-parser and flow-gate-import both
  // fixed this identically; the gate-import form is kept.)
  const codePoint = (digits: string, radix: number): string => {
    const cp = parseInt(digits, radix);
    if (!Number.isInteger(cp) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      throw new Error(
        `Cannot read .wsp workspace: numeric character reference "&#${radix === 16 ? "x" : ""}${digits};" is not a valid Unicode code point.`,
      );
    }
    return String.fromCodePoint(cp);
  };
  // One pass (the gating.ts form): text a replacement generates must
  // never be decoded again — `&#x26;#65;` is the literal text `&#65;`,
  // not "A", and the chained replaces decoded it twice (a cascaded
  // surrogate reference then threw where the file is merely text).
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|quot|apos|gt|lt|amp);/g, (_, body: string) => {
    switch (body) {
      case "quot":
        return '"';
      case "apos":
        return "'";
      case "gt":
        return ">";
      case "lt":
        return "<";
      case "amp":
        return "&";
      default:
        return body.startsWith("#x") ? codePoint(body.slice(2), 16) : codePoint(body.slice(1), 10);
    }
  });
}

function parseXml(xml: string): XmlNode {
  let i = 0;
  const n = xml.length;
  const fail = (msg: string): never => {
    throw new Error(`Cannot read .wsp workspace: ${msg} (at offset ${i}).`);
  };
  function parseElement(depth = 0): XmlNode {
    // Depth cap (sweep 129, mirroring pzfx's 200): this parser
    // recurses per nesting level, so a wrapper nested tens of
    // thousands deep must refuse by name, not overflow the stack
    // with a raw RangeError. Real workspaces nest a few dozen deep
    // (population trees included).
    if (depth > 200) fail("XML nested deeper than 200 levels");
    // xml[i] === '<', not a PI/comment/CDATA (handled by caller).
    i++; // '<'
    const tagStart = i;
    while (i < n && !/[\s/>]/.test(xml[i])) i++;
    const rawTag = xml.slice(tagStart, i);
    if (!rawTag) fail("empty element name");
    const node: XmlNode = { tag: localName(rawTag), attrs: {}, children: [], text: "" };
    const seenAttrs = new Set<string>();
    for (;;) {
      while (i < n && /\s/.test(xml[i])) i++;
      if (xml.startsWith("/>", i)) {
        i += 2;
        return node;
      }
      if (xml[i] === ">") {
        i++;
        break;
      }
      if (i >= n) fail(`unterminated <${rawTag}>`);
      const nameStart = i;
      while (i < n && !/[\s=/>]/.test(xml[i])) i++;
      // A stray "/" (not part of "/>") or "=" here consumes nothing, so
      // the loop would repeat at the same offset forever — refuse the
      // malformed tag instead of hanging the import.
      if (i === nameStart) fail(`malformed attribute in <${rawTag}>`);
      const rawAttrName = xml.slice(nameStart, i);
      // Plane16b-C: the same attribute twice on one element is
      // malformed XML — the later value silently won (a second
      // `uri` replaced the DataSet path outright). Refuse by
      // name; different prefixes sharing a local name stay legal
      // (distinct expanded names, last-wins as before).
      if (seenAttrs.has(rawAttrName)) fail(`duplicate attribute "${rawAttrName}" in <${rawTag}>`);
      seenAttrs.add(rawAttrName);
      const attrName = localName(rawAttrName);
      while (i < n && /\s/.test(xml[i])) i++;
      let attrValue = "";
      if (xml[i] === "=") {
        i++;
        while (i < n && /\s/.test(xml[i])) i++;
        const quote = xml[i];
        if (quote !== '"' && quote !== "'") fail(`attribute ${attrName} is not quoted`);
        i++;
        const valueStart = i;
        while (i < n && xml[i] !== quote) i++;
        attrValue = unescapeXml(xml.slice(valueStart, i));
        i++; // closing quote
      }
      if (attrName) node.attrs[attrName] = attrValue;
    }
    for (;;) {
      if (i >= n) fail(`unterminated <${rawTag}>`);
      if (xml.startsWith("</", i)) {
        i += 2;
        const endStart = i;
        while (i < n && xml[i] !== ">") i++;
        const endTag = xml.slice(endStart, i).trim();
        i++; // '>'
        if (localName(endTag) !== node.tag) fail(`</${endTag}> closes <${rawTag}>`);
        return node;
      }
      if (xml.startsWith("<!--", i)) {
        const end = xml.indexOf("-->", i);
        if (end < 0) fail("unterminated comment");
        i = end + 3;
        continue;
      }
      if (xml.startsWith("<![CDATA[", i)) {
        const end = xml.indexOf("]]>", i);
        if (end < 0) fail("unterminated CDATA");
        node.text += xml.slice(i + 9, end);
        i = end + 3;
        continue;
      }
      if (xml.startsWith("<?", i)) {
        const end = xml.indexOf("?>", i);
        if (end < 0) fail("unterminated processing instruction");
        i = end + 2;
        continue;
      }
      if (xml[i] === "<") {
        node.children.push(parseElement(depth + 1));
        continue;
      }
      const textStart = i;
      while (i < n && xml[i] !== "<") i++;
      node.text += unescapeXml(xml.slice(textStart, i));
    }
  }
  // Skip prolog, comments, DOCTYPE.
  for (;;) {
    while (i < n && /\s/.test(xml[i])) i++;
    if (xml.startsWith("<?", i)) {
      const end = xml.indexOf("?>", i);
      if (end < 0) fail("unterminated processing instruction");
      i = end + 2;
    } else if (xml.startsWith("<!--", i)) {
      const end = xml.indexOf("-->", i);
      if (end < 0) fail("unterminated comment");
      i = end + 3;
    } else if (xml.startsWith("<!", i)) {
      const end = xml.indexOf(">", i);
      if (end < 0) fail("unterminated declaration");
      i = end + 1;
    } else break;
  }
  if (xml[i] !== "<") fail("no root element");
  const root = parseElement();
  // Only whitespace, comments and processing instructions may follow
  // the root — trailing junk or a second root element means a
  // concatenated/corrupt file, not a workspace to half-read.
  for (;;) {
    while (i < n && /\s/.test(xml[i])) i++;
    if (xml.startsWith("<?", i)) {
      const end = xml.indexOf("?>", i);
      if (end < 0) fail("unterminated processing instruction");
      i = end + 2;
    } else if (xml.startsWith("<!--", i)) {
      const end = xml.indexOf("-->", i);
      if (end < 0) fail("unterminated comment");
      i = end + 3;
    } else break;
  }
  if (i < n) fail("trailing content after the root element");
  return root;
}

const childrenOf = (node: XmlNode, tag: string): XmlNode[] =>
  node.children.filter((c) => c.tag === tag);
const childOf = (node: XmlNode, tag: string): XmlNode | undefined =>
  node.children.find((c) => c.tag === tag);
const num = (v: string | undefined): number | undefined => {
  if (v === undefined || v.trim() === "") return undefined;
  const parsed = Number(v);
  return Number.isFinite(parsed) ? parsed : undefined;
};

// ── Sample pieces ─────────────────────────────────────────────────────────

function sourcePathFromUri(uri: string | undefined): string {
  if (!uri) return "";
  let path = uri;
  if (path.startsWith("file://")) {
    // `file://server/share/x.fcs` names a network share: the authority
    // is part of the path (`//server/share/x.fcs`), not disposable
    // scheme noise. An empty authority (`file:///x`) and `localhost`
    // both mean the local root path that follows.
    const rest = path.slice("file://".length);
    const slash = rest.indexOf("/");
    const authority = slash >= 0 ? rest.slice(0, slash) : rest;
    const tail = slash >= 0 ? rest.slice(slash) : "";
    path = authority === "" || authority === "localhost" ? tail : `//${authority}${tail}`;
  } else if (path.startsWith("file:")) path = path.slice("file:".length);
  try {
    path = decodeURIComponent(path);
  } catch {
    // Keep the raw spelling.
  }
  return path;
}

/** Resolve one sample's DataSet path against the workspace file's
 *  folder (FCS Lane C): FlowJo writes relative URIs for samples that
 *  live beside the `.wsp`, and the importer must look there — not in
 *  the process working directory. Absolute paths (POSIX, Windows
 *  drive, UNC) pass through; an empty path stays empty. The join
 *  keeps the workspace path's own separator style. */
export function resolveWspSamplePath(workspacePath: string, sourcePath: string): string {
  if (!sourcePath) return "";
  if (sourcePath.startsWith("/") || sourcePath.startsWith("\\\\") || /^[A-Za-z]:[\\/]/.test(sourcePath)) {
    return sourcePath;
  }
  const sep = workspacePath.includes("\\") && !workspacePath.includes("/") ? "\\" : "/";
  const cut = Math.max(workspacePath.lastIndexOf("/"), workspacePath.lastIndexOf("\\"));
  if (cut < 0) return sourcePath;
  const dir = workspacePath.slice(0, cut);
  // A drive-relative "C:file.fcs" names a file beside the workspace
  // only when the workspace is on that same drive (sweep 142): on a
  // different drive it must not silently resolve to an unrelated
  // same-named file beside the workspace, so the drive-qualified
  // reference passes through unresolved (CodeRabbit #425). Its
  // separators follow the workspace's style either way (a
  // Windows-written "sub\\file.fcs" beside a POSIX workspace is a
  // subfolder, not a backslash in a filename).
  const drive = /^([A-Za-z]):/.exec(sourcePath)?.[1];
  if (drive && workspacePath[1] !== ":") return sourcePath;
  if (drive && workspacePath[0].toLowerCase() !== drive.toLowerCase()) return sourcePath;
  const rel0 = drive ? sourcePath.slice(2) : sourcePath;
  const rel = sep === "\\" ? rel0.replace(/\//g, "\\") : rel0.replace(/\\/g, "/");
  return dir ? `${dir}${sep}${rel}` : `${sep}${rel}`;
}

function readCompensation(node: XmlNode | undefined, warnings: string[], sampleName: string): FlowCompensationRef | undefined {
  if (!node) return undefined;
  const paramsNode = childOf(node, "parameters");
  const fluorochromes = (paramsNode ? childrenOf(paramsNode, "parameter") : [])
    .map((p) => p.attrs.name)
    .filter((name): name is string => !!name);
  if (!fluorochromes.length) {
    warnings.push(`Sample "${sampleName}": spillover matrix declares no parameters — compensation skipped.`);
    return undefined;
  }
  // Parameter cap before the n² allocation below (sweep 129): a
  // crafted file naming tens of thousands of parameters would force
  // ~10⁹ cells from the name list alone, before any coefficient is
  // read. Real matrices are <100 parameters.
  if (fluorochromes.length > 512) {
    warnings.push(
      `Sample "${sampleName}": spillover matrix names ${fluorochromes.length} parameters — over the 512-parameter limit Titer reads; compensation skipped.`,
    );
    return undefined;
  }
  // The matrix must be complete and unambiguous: zero-filling a
  // missing coefficient (or collapsing a duplicate name via indexOf)
  // imports a plausible-looking matrix that compensates wrongly, so
  // any gap/duplicate/unknown entry skips compensation with a warning
  // — the Gating-ML matrix parser refuses the same defects.
  const problems: string[] = [];
  if (new Set(fluorochromes).size !== fluorochromes.length) {
    problems.push("duplicate parameter names");
  }
  const spillover: number[][] = fluorochromes.map(() => fluorochromes.map(() => 0));
  const filled: boolean[][] = fluorochromes.map(() => fluorochromes.map(() => false));
  const seenRows = new Set<string>();
  for (const row of childrenOf(node, "spillover")) {
    const rowName = row.attrs.parameter ?? "";
    const r = fluorochromes.indexOf(rowName);
    if (r < 0) {
      problems.push(`spillover row for unknown parameter "${rowName}"`);
      continue;
    }
    if (seenRows.has(rowName)) problems.push(`duplicate spillover row for "${rowName}"`);
    seenRows.add(rowName);
    for (const coeff of childrenOf(row, "coefficient")) {
      const colName = coeff.attrs.parameter ?? "";
      const c = fluorochromes.indexOf(colName);
      if (c < 0) {
        problems.push(`coefficient for unknown parameter "${colName}" in row "${rowName}"`);
        continue;
      }
      const value = num(coeff.attrs.value);
      if (value === undefined) {
        problems.push(`missing or non-numeric coefficient "${rowName}" → "${colName}"`);
        continue;
      }
      if (filled[r][c]) problems.push(`duplicate coefficient "${rowName}" → "${colName}"`);
      filled[r][c] = true;
      spillover[r][c] = value;
    }
  }
  let missing = 0;
  let firstMissing = "";
  filled.forEach((rowFilled, r) =>
    rowFilled.forEach((cellFilled, c) => {
      if (!cellFilled) {
        missing++;
        if (!firstMissing) firstMissing = `"${fluorochromes[r]}" → "${fluorochromes[c]}"`;
      }
    }),
  );
  if (missing) problems.push(`${missing} coefficient(s) missing (e.g. ${firstMissing})`);
  if (problems.length) {
    warnings.push(
      `Sample "${sampleName}": spillover matrix is incomplete or inconsistent (${problems.join("; ")}) — compensation skipped rather than zero-filled.`,
    );
    return undefined;
  }
  return { fluorochromes, spillover, source: "file", applied: false };
}

interface SampleReadState {
  sampleName: string;
  parameters: FlowParameterMeta[];
  /** Matrix fluorochrome names, known before `parameters` is inferred:
   *  the alias lookup must resolve Comp- names while transforms are
   *  read, when a keyword-less sample has no parameter list yet. */
  compNames: string[];
  compPrefix: string;
  transformsByParam: Map<string, ResolvedFlowTransform>;
  warnings: string[];
}

/** Comp-CD4 / Comp1-CD4 → CD4 when the prefix is this sample's matrix
 *  prefix (or a Comp<N>- spelling) and the bare name is a parameter —
 *  or a matrix fluorochrome, before the parameter list exists. */
function bareParam(state: SampleReadState, name: string): string {
  const names = new Set(state.parameters.map((p) => p.name));
  const known = (n: string): boolean => names.has(n) || state.compNames.includes(n);
  if (known(name) && names.has(name)) return name;
  if (state.compPrefix && name.startsWith(state.compPrefix)) {
    const bare = name.slice(state.compPrefix.length);
    if (known(bare)) return bare;
  }
  const m = /^Comp\d*-(.+)$/.exec(name);
  if (m && known(m[1])) return m[1];
  return name;
}

/** Local display scale at a data-space point: the derivative of the
 *  parameter's display transform there (1 without a transform). For an
 *  affine transform this is the exact axis scale; for a nonlinear one
 *  it is the first-order (Jacobian) scale the ellipse covariance
 *  transform uses (Low42). NaN when the scaled difference is unusable. */
function displayScale(state: SampleReadState, param: string, centre: number): number {
  if (!state.transformsByParam.has(param)) return 1;
  const h = Math.max(1, Math.abs(centre)) * 1e-6;
  const scale = (displayValue(state, param, centre + h) - displayValue(state, param, centre - h)) / (2 * h);
  return Number.isFinite(scale) && scale > 0 ? scale : NaN;
}

/** Data-space gate coordinate → readable/display space. */
function displayValue(state: SampleReadState, param: string, data: number): number {
  const t = state.transformsByParam.get(param);
  return t ? applyTransformValue(t, data) : data;
}

function readTransforms(
  sampleNode: XmlNode,
  state: SampleReadState,
): FlowTransformRef[] {
  const out: FlowTransformRef[] = [];
  const seen = new Set<string>();
  const container = childOf(sampleNode, "Transformations");
  if (!container) return out;
  for (const el of container.children) {
    const paramEl = childOf(el, "parameter");
    const rawName = paramEl?.attrs.name;
    if (!rawName) continue;
    const parameter = bareParam(state, rawName);
    if (seen.has(parameter)) continue; // Comp- duplicate of the bare entry
    let ref: FlowTransformRef | undefined;
    switch (el.tag) {
      case "logicle":
        ref = {
          parameter,
          kind: "logicle",
          params: { T: num(el.attrs.T) ?? 262144, W: num(el.attrs.W) ?? 0.5, M: num(el.attrs.M) ?? 4.5, A: num(el.attrs.A) ?? 0 },
        };
        break;
      case "biex": {
        const width = num(el.attrs.width) ?? -10;
        const w = width < 0 ? Math.log10(-width) / 2 : 0.5;
        ref = {
          parameter,
          kind: "logicle",
          params: { T: num(el.attrs.maxRange) ?? 262144, W: w, M: num(el.attrs.pos) ?? 4.5, A: num(el.attrs.neg) ?? 0 },
        };
        state.warnings.push(
          `Sample "${state.sampleName}": FlowJo biex transform on "${parameter}" approximated as logicle (T=${ref.params.T}, W=${w}, M=${ref.params.M}, A=${ref.params.A}) — agreement ~1e-3 of display scale.`,
        );
        break;
      }
      case "linear":
        ref = {
          parameter,
          kind: "linear",
          params: { T: num(el.attrs.maxRange) ?? 262144, A: num(el.attrs.minRange) ?? 0 },
        };
        break;
      case "fasinh":
        ref = {
          parameter,
          kind: "arcsinh",
          params: { T: num(el.attrs.T) ?? 262144, M: num(el.attrs.M) ?? 4.5, A: num(el.attrs.A) ?? 0 },
        };
        break;
      case "log": {
        // FlowJo's offset is a raw threshold: flowKit clamps raw input
        // to offset and computes log10(x/offset)/decades. The equivalent
        // Titer log (top T maps to display 1, pile-up at floor 0) has
        // T = offset·base^decades with base 10 — raw 100 at offset 10,
        // decades 4 then displays 0.25, where reading offset as the
        // display floor put it at 10. A missing/non-positive offset
        // keeps the legacy floor reading.
        const decades = num(el.attrs.decades) ?? 4.5;
        const offset = num(el.attrs.offset);
        // Sweep 131: Titer's writer records a non-default log base /
        // floor as titer:base / titer:floor (local names base/floor
        // here) — offset/decades alone assume base 10 / floor 0, so
        // dropping them moved every bound on re-import. With a base,
        // T = offset·base^decades; the floor rides along as written.
        const titerBase = num(el.attrs.base);
        const titerFloor = num(el.attrs.floor);
        const base = titerBase !== undefined && titerBase > 1 ? titerBase : 10;
        ref =
          offset !== undefined && offset > 0
            ? {
                parameter,
                kind: "log",
                params: {
                  M: decades,
                  T: offset * base ** decades,
                  floor: titerFloor ?? 0,
                  ...(titerBase !== undefined && titerBase > 1 ? { base: titerBase } : {}),
                },
              }
            : {
                parameter,
                kind: "log",
                params: {
                  M: decades,
                  floor: titerFloor ?? offset ?? 0,
                  ...(titerBase !== undefined && titerBase > 1 ? { base: titerBase } : {}),
                },
              };
        break;
      }
      default:
        state.warnings.push(
          `Sample "${state.sampleName}": transform "${el.tag}" on "${parameter}" is not supported — skipped, gate coordinates on it read as data space.`,
        );
        continue;
    }
    try {
      state.transformsByParam.set(parameter, resolveTransform(ref.kind, ref.params));
      // Imported now under the current convention (gate bounds are
      // converted with it below): stamp the ref so it never reads
      // back as a legacy unmarked transform after a save.
      ref.params.convention = FLOW_TRANSFORM_CONVENTION_CURRENT;
    } catch (e) {
      state.warnings.push(
        `Sample "${state.sampleName}": transform on "${parameter}" skipped (${e instanceof Error ? e.message : String(e)}).`,
      );
      continue;
    }
    seen.add(parameter);
    out.push(ref);
  }
  return out;
}

// ── Gates ─────────────────────────────────────────────────────────────────

function dimensionParam(state: SampleReadState, dim: XmlNode): string {
  const fcsDim = childOf(dim, "fcs-dimension") ?? childOf(dim, "parameter");
  return bareParam(state, fcsDim?.attrs.name ?? dim.attrs.name ?? "");
}

function readGatePredicate(
  state: SampleReadState,
  gateEl: XmlNode,
  popName: string,
  // Registers a synthetic operand population (open-rectangle expansion)
  // and returns its id. Absent only if a caller has no tree to hold it.
  registerSynthetic?: (name: string, predicate: FlowPopulationPredicate) => string,
): FlowPopulationPredicate | undefined {
  const dims = childrenOf(gateEl, "dimension");
  // A gate whose bounds cannot persist (inverted, or non-finite after
  // the display transform) is dropped with its reason: the persistence
  // reader drops such predicates on reload, which would silently widen
  // the population to all parent events.
  const dropGate = (reason: string): undefined => {
    state.warnings.push(
      `Sample "${state.sampleName}": gate "${popName}" (${gateEl.tag}) ${reason} — population kept without a predicate.`,
    );
    return undefined;
  };
  switch (gateEl.tag) {
    case "RectangleGate": {
      // Bounds in display space; undefined = the file leaves that side
      // open. A present bound that transforms non-finite cannot persist.
      const readDim = (dim: XmlNode): { param: string; min?: number; max?: number; unreadable?: boolean } => {
        const param = dimensionParam(state, dim);
        const min = num(dim.attrs.min);
        const max = num(dim.attrs.max);
        // A bound the file carries but that does not read as a finite
        // number (min="abc", max="Infinity") must never be read as an
        // open side — that silently widens the gate. Flag it and let
        // badBounds drop the gate loudly, like the bounds below that
        // transform non-finite.
        const unreadable =
          (dim.attrs.min !== undefined && min === undefined) || (dim.attrs.max !== undefined && max === undefined);
        return {
          param,
          ...(unreadable ? { unreadable: true } : {}),
          ...(min !== undefined ? { min: displayValue(state, param, min) } : {}),
          ...(max !== undefined ? { max: displayValue(state, param, max) } : {}),
        };
      };
      const badBounds = (d: { param: string; min?: number; max?: number; unreadable?: boolean }): string | undefined => {
        if (d.unreadable) {
          return `has a non-numeric bound on "${d.param}"`;
        }
        if ((d.min !== undefined && !Number.isFinite(d.min)) || (d.max !== undefined && !Number.isFinite(d.max))) {
          return `has a non-finite bound on "${d.param}"`;
        }
        if (d.min !== undefined && d.max !== undefined && d.min > d.max) {
          return `has inverted bounds on "${d.param}" (min ${d.min} > max ${d.max})`;
        }
        return undefined;
      };
      if (dims.length === 1) {
        const d = readDim(dims[0]);
        const bad = badBounds(d);
        if (bad) return dropGate(bad);
        return {
          kind: "range",
          param: d.param,
          ...(d.min !== undefined ? { min: d.min } : {}),
          // FlowJo rectangle maxima are exclusive (Low41), exactly the
          // range predicate's half-open max — no widening.
          ...(d.max !== undefined ? { max: d.max } : {}),
        };
      }
      if (dims.length === 2) {
        const [x, y] = [readDim(dims[0]), readDim(dims[1])];
        const bad = badBounds(x) ?? badBounds(y);
        if (bad) return dropGate(bad);
        if (x.min !== undefined && x.max !== undefined && y.min !== undefined && y.max !== undefined) {
          return {
            kind: "rect",
            xParam: x.param,
            yParam: y.param,
            xMin: x.min,
            xMax: x.max,
            yMin: y.min,
            yMax: y.max,
            upperExclusive: true,
          };
        }
        // Open rectangle: ±Infinity rect bounds would JSON-persist as
        // null and the predicate would drop on reload, widening the
        // population to everything. Expand into a boolean AND of range
        // populations instead, as the Gating-ML importer does. FlowJo
        // rectangle maxima are exclusive (Low41), exactly the range
        // predicate's half-open max — no widening.
        const bounded = [x, y].filter((d) => d.min !== undefined || d.max !== undefined);
        if (!bounded.length) return dropGate("has no bounds on either dimension");
        const ranges = bounded.map(
          (d): FlowPopulationPredicate => ({
            kind: "range",
            param: d.param,
            ...(d.min !== undefined ? { min: d.min } : {}),
            ...(d.max !== undefined ? { max: d.max } : {}),
          }),
        );
        if (ranges.length === 1) return ranges[0];
        if (!registerSynthetic) return dropGate("is an open rectangle with nowhere to hold its expansion");
        const populationIds = bounded.map((d, i) => registerSynthetic(`${popName} (${d.param})`, ranges[i]));
        return { kind: "boolean", op: "and", populationIds };
      }
      break;
    }
    case "PolygonGate": {
      if (dims.length !== 2) break;
      const xParam = dimensionParam(state, dims[0]);
      const yParam = dimensionParam(state, dims[1]);
      const vertices: [number, number][] = [];
      for (const vertex of childrenOf(gateEl, "vertex")) {
        const coords = childrenOf(vertex, "coordinate").map((c) => num(c.attrs.value));
        if (coords.length !== 2 || coords[0] === undefined || coords[1] === undefined) {
          // Dropping the vertex would silently change the polygon's
          // shape — refuse the predicate, keep the population.
          state.warnings.push(
            `Sample "${state.sampleName}": polygon gate "${popName}" has a vertex with missing or non-numeric coordinates — population kept without a predicate.`,
          );
          return undefined;
        }
        vertices.push([displayValue(state, xParam, coords[0]), displayValue(state, yParam, coords[1])]);
      }
      // A finite vertex can transform non-finite (sweep 129): it would
      // JSON-persist as null and the predicate would drop on reload,
      // silently widening the population — drop it loudly instead,
      // as the rectangle bounds above do.
      if (vertices.some(([vx, vy]) => !Number.isFinite(vx) || !Number.isFinite(vy))) {
        return dropGate("has a non-finite vertex after the display transform");
      }
      if (vertices.length >= 3) return { kind: "polygon", xParam, yParam, vertices };
      break;
    }
    case "EllipsoidGate": {
      if (dims.length !== 2) break;
      const xParam = dimensionParam(state, dims[0]);
      const yParam = dimensionParam(state, dims[1]);
      const mean = childOf(gateEl, "mean");
      const meanCoords = mean ? childrenOf(mean, "coordinate").map((c) => num(c.attrs.value)) : [];
      const cov = childOf(gateEl, "covarianceMatrix");
      const rows = cov ? childrenOf(cov, "row").map((r) => childrenOf(r, "entry").map((e) => num(e.attrs.value))) : [];
      const distanceEl = childOf(gateEl, "distanceSquare");
      const distanceSquare = distanceEl ? num(distanceEl.attrs.value) : 1;
      if (
        meanCoords.length !== 2 || meanCoords[0] === undefined || meanCoords[1] === undefined ||
        rows.length !== 2 || rows.some((r) => r.length !== 2 || r.some((v) => v === undefined)) ||
        // distanceSquare ≤ 0 (or unreadable when present) gives zero /
        // NaN radii — the gating-ml importer refuses it; so does this.
        distanceSquare === undefined || distanceSquare <= 0
      ) break;
      const [[c11, c12], [c21, c22]] = rows as [[number, number], [number, number]];
      // Sweep 134 (gating.ts mirror): asymmetry tolerance relative to
      // the matrix's own scale, not floored at 1 — at display scale
      // the floor admitted opposite-sign off-diagonals and read a
      // rotated ellipse where the symmetric part is a circle.
      const covScale = Math.max(Math.abs(c11), Math.abs(c22), Math.abs(c12), Math.abs(c21));
      if (Math.abs(c12 - c21) > 1e-9 * covScale) break;
      const cxData = meanCoords[0];
      const cyData = meanCoords[1];
      // Low42: transform the covariance BEFORE decomposing it. Scaling
      // the axes independently does not preserve a rotated ellipse's
      // angle, so the display-space covariance is D·Σ·D with D the
      // local display scales at the centre (exact for affine axes,
      // first-order Jacobian for nonlinear ones). Without transforms
      // both scales are 1 and this is the plain decomposition.
      const sx = displayScale(state, xParam, cxData);
      const sy = displayScale(state, yParam, cyData);
      if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
        return dropGate("has a non-finite centre or radius");
      }
      // Sweep 135: normalise the covariance BEFORE the display
      // scales touch it. Forming D·Σ·D unscaled (c11·sx²) overflows
      // at c11=1e308, sx=10 (s11=Infinity, gate dropped though the
      // radius √1e308·10=1e155 is finite) and underflows at
      // c11=1e-320, sx=1e-5 (s11=0, dropped though the radius
      // ~1e-165 is representable) — sweep 134's normalisation only
      // helped at sx=sy=1. Factored: display covariance is
      // covScale·sMax²·[[m11·ax², m12·ax·ay], [·, m22·ay²]] with
      // m = Σ/covScale and ax, ay the axis scales relative to
      // sMax=max(sx, sy), so every formed entry is ≤ 1 in magnitude
      // and the scales fold back in as radius factors below.
      if (!(covScale > 0)) break;
      const m11 = c11 / covScale;
      const m12 = c12 / covScale;
      const m22 = c22 / covScale;
      const sMax = Math.max(sx, sy);
      const ax = sx / sMax;
      const ay = sy / sMax;
      const t11 = m11 * ax * ax;
      const t12 = m12 * ax * ay;
      const t22 = m22 * ay * ay;
      // Eigen-decomposition of the symmetric display covariance, on
      // scale-normalised entries (sweep 134): unscaled, the
      // off-diagonal square underflows to 0 for subnormal entries
      // (a degenerate line reads as a circle) and the trace
      // overflows near 1e308 (a finite radius drops).
      const tScale = Math.max(Math.abs(t11), Math.abs(t22), Math.abs(t12));
      if (!(tScale > 0)) break;
      const n11 = t11 / tScale;
      const n12 = t12 / tScale;
      const n22 = t22 / tScale;
      const trace = n11 + n22;
      const disc = Math.sqrt(Math.max(0, ((n11 - n22) / 2) ** 2 + n12 * n12));
      const l1 = trace / 2 + disc;
      // l2 via det/l1 (gating.ts mirror): trace/2 - disc cancels
      // when ry << rx and breaks exact ellipse round-trip.
      const l2 = l1 > 0 ? (n11 * n22 - n12 * n12) / l1 : Number.NaN;
      // Minor-axis validity from det(m), not det(n): when the axis
      // scales are far apart the minor t-entries underflow to 0
      // (det(n)=0) while the minor radius itself is representable.
      const detM = m11 * m22 - m12 * m12;
      // Sweep 136: subnormal-but-nonzero intermediates quantise the
      // minor radius even when nothing underflows to 0 — cov=I under
      // sy=1e-160 gives t22=1e-320 and ry 5.6e-6 low (4.8% high at
      // sy=3e-162), and cov diag(1e308, 1e-12) gives m22=1e-320 with
      // the same quantisation inside detM itself. Route ry (and rx
      // when tScale is subnormal) through the log domain whenever
      // any nonzero normalised entry is subnormal, with det taken
      // from the ORIGINAL entries' logs when the m entries cannot
      // carry it.
      const MIN_POSITIVE = 2.2250738585072014e-308;
      const subnormal = (v: number) => v !== 0 && Math.abs(v) < MIN_POSITIVE;
      const mUnreliable =
        subnormal(m11) || subnormal(m12) || subnormal(m22) ||
        (m11 === 0 && c11 !== 0) || (m12 === 0 && c12 !== 0) || (m22 === 0 && c22 !== 0);
      const logDetHalf = (): number => {
        if (!mUnreliable && detM > 0) return Math.log(covScale) + Math.log(detM) / 2;
        // log|c11·c22 − c12²| / 2 from the original entries: each
        // term's log is exact even when the product over/underflows
        // or the normalised entry quantised.
        const termA = c11 !== 0 && c22 !== 0 ? Math.log(Math.abs(c11)) + Math.log(Math.abs(c22)) : -Infinity;
        const termB = c12 !== 0 ? 2 * Math.log(Math.abs(c12)) : -Infinity;
        const signA = Math.sign(c11) * Math.sign(c22);
        let logDet: number;
        if (signA < 0) {
          // Sweep 137: c11·c22 < 0 makes det = c11·c22 − c12²
          // negative (indefinite covariance) — log|det| here read
          // diag(1, −1) as a unit circle instead of dropping the
          // gate as the pre-sweep-136 detM > 0 check did.
          logDet = -Infinity;
        } else if (termA <= termB) {
          logDet = -Infinity;
        } else {
          logDet = termA + Math.log(-Math.expm1(termB - termA));
        }
        return logDet / 2;
      };
      const detHalf = logDetHalf();
      if (!(l1 > 0) || !(detHalf > -Infinity)) break;
      const rotation = (Math.atan2(2 * n12, n11 - n22) / 2) * (180 / Math.PI);
      const cx = displayValue(state, xParam, cxData);
      const cy = displayValue(state, yParam, cyData);
      // Radii are √λ · √tScale · sMax · √covScale ·
      // √distanceSquare, multiplied largest·smallest·… so no
      // intermediate over/underflows while the radius itself is
      // representable.
      const radius = (lambda: number): number => {
        const factors = [
          Math.sqrt(lambda),
          Math.sqrt(tScale),
          sMax,
          Math.sqrt(covScale),
          Math.sqrt(distanceSquare),
        ].sort((a, b) => b - a);
        let result = 1;
        while (factors.length) {
          result *= factors.shift()!;
          if (factors.length) result *= factors.pop()!;
        }
        return result;
      };
      // Sweep 136: when tScale itself is subnormal, radius(l1)
      // inherits its quantisation — recover rx from the trace
      // (λ1 = trace/2·(1+√(1−4·det/trace²))) in the log domain.
      // Only for non-negative diagonal entries (a real covariance);
      // otherwise the factored radius stands.
      let logRx: number | undefined;
      if (subnormal(tScale) && c11 >= 0 && c22 >= 0 && (c11 > 0 || c22 > 0)) {
        const traceTerms = [
          ...(c11 > 0 ? [Math.log(c11) + 2 * Math.log(sx)] : []),
          ...(c22 > 0 ? [Math.log(c22) + 2 * Math.log(sy)] : []),
        ];
        const hi = Math.max(...traceTerms);
        const logTrace = hi + Math.log(traceTerms.reduce((s, t) => s + Math.exp(t - hi), 0));
        const q = Math.exp(2 * Math.log(sx) + 2 * Math.log(sy) + 2 * detHalf - 2 * logTrace);
        if (Number.isFinite(q) && q <= 0.25) {
          const logLambda1 = logTrace - Math.LN2 + Math.log1p(Math.sqrt(Math.max(0, 1 - 4 * q)));
          logRx = (Math.log(distanceSquare) + logLambda1) / 2;
        }
      }
      const rx = logRx !== undefined ? Math.exp(logRx) : radius(l1);
      // l2 underflowed (or quantised, sweep 136) with the minor
      // t-entries: recover ry from
      // rx·ry = distanceSquare·√det(D·Σ·D)
      //      = distanceSquare·sx·sy·√det(Σ), in the log domain so
      // no intermediate over/underflows either.
      const ryLogRoute =
        !(l2 > 0) ||
        subnormal(l2) ||
        subnormal(tScale) ||
        subnormal(t11) || subnormal(t12) || subnormal(t22) ||
        subnormal(ax) || subnormal(ay) ||
        mUnreliable;
      const ry = ryLogRoute
        ? Math.exp(
            Math.log(sx) +
              Math.log(sy) +
              detHalf +
              Math.log(distanceSquare) -
              (logRx ?? Math.log(rx)),
          )
        : radius(l2);
      // A radius past f64, or a finite centre transforming non-finite
      // (sweep 129), JSON-persists as null and drops on reload,
      // widening the population. Drop loudly.
      if (![cx, cy, rx, ry, rotation].every(Number.isFinite)) {
        return dropGate("has a non-finite centre or radius");
      }
      return { kind: "ellipse", xParam, yParam, cx, cy, rx, ry, ...(rotation ? { rotation } : {}) };
    }
    case "QuadrantGate": {
      const dividers = childrenOf(gateEl, "divider");
      const quadrants = childrenOf(gateEl, "Quadrant");
      if (dividers.length !== 2 || !quadrants.length) break;
      if (quadrants.length > 1) {
        state.warnings.push(
          `Sample "${state.sampleName}": quadrant gate "${popName}" carries ${quadrants.length} quadrants — only the first is read.`,
        );
      }
      const dividerInfo = dividers.map((d) => {
        const param = dimensionParam(state, d);
        const value = num(childOf(d, "value")?.text.trim());
        return { id: d.attrs.id ?? param, param, value };
      });
      const positions = childrenOf(quadrants[0], "position");
      const side = (info: (typeof dividerInfo)[number]): boolean | undefined => {
        const pos = positions.find((p) => p.attrs.divider_ref === info.id);
        const location = num(pos?.attrs.location);
        if (location === undefined || info.value === undefined) return undefined;
        return location > info.value;
      };
      const xAbove = side(dividerInfo[0]);
      const yAbove = side(dividerInfo[1]);
      if (xAbove === undefined || yAbove === undefined || dividerInfo[0].value === undefined || dividerInfo[1].value === undefined) break;
      const quadrant = xAbove ? (yAbove ? "Q1" : "Q4") : yAbove ? "Q2" : "Q3";
      const xThreshold = displayValue(state, dividerInfo[0].param, dividerInfo[0].value);
      const yThreshold = displayValue(state, dividerInfo[1].param, dividerInfo[1].value);
      // A finite divider can transform non-finite (sweep 129) and
      // would drop on reload, widening the population — drop loudly.
      if (!Number.isFinite(xThreshold) || !Number.isFinite(yThreshold)) {
        return dropGate("has a non-finite divider threshold after the display transform");
      }
      return {
        kind: "quadrant",
        xParam: dividerInfo[0].param,
        yParam: dividerInfo[1].param,
        xThreshold,
        yThreshold,
        quadrant,
      };
    }
  }
  state.warnings.push(
    `Sample "${state.sampleName}": gate "${popName}" (${gateEl.tag}) could not be read — population kept without a predicate.`,
  );
  return undefined;
}

// ── Population tree ───────────────────────────────────────────────────────

interface TreeReadState {
  state: SampleReadState;
  rootId: string;
  /** Every original root-child name, reserved before the tree reads so
   *  synthetic root operands can be uniquified against all of them —
   *  including root children declared after the gate that mints. */
  reservedRootNames: Set<string>;
  populations: FlowPopulationRef[];
  counts: Record<string, number>;
  /** Slash path from the root (excluding root) → population id. */
  idByPath: Map<string, string>;
  counter: number;
  /** Boolean populations whose operands resolve after the tree is read. */
  pendingBooleans: { id: string; op: "and" | "or" | "not"; paths: string[]; name: string }[];
}

function readPopulationNode(
  tree: TreeReadState,
  node: XmlNode,
  parentId: string,
  parentPath: string,
): void {
  const name = node.attrs.name ?? "(unnamed)";
  const id = `wsp-pop-${++tree.counter}`;
  const path = parentPath ? `${parentPath}/${name}` : name;
  tree.idByPath.set(path, id);
  const count = num(node.attrs.count);
  if (count !== undefined) tree.counts[id] = count;
  const pop: FlowPopulationRef = { id, name, parentId };
  if (node.tag === "AndNode" || node.tag === "OrNode" || node.tag === "NotNode") {
    const op = node.tag === "AndNode" ? "and" : node.tag === "OrNode" ? "or" : "not";
    const dependents = childOf(node, "Dependents");
    const paths = dependents
      ? childrenOf(dependents, "Dependent").map((d) => d.attrs.name ?? "").filter(Boolean)
      : [];
    tree.pendingBooleans.push({ id, op, paths, name });
  } else {
    const gate = childOf(node, "Gate");
    const gateEl = gate?.children.find((c) => c.tag.endsWith("Gate"));
    if (gateEl) {
      // Synthetic operands (open-rectangle expansion) hang off the root
      // — never off the boolean population itself, which would cycle —
      // and stay out of idByPath so Dependent paths cannot name them.
      const registerSynthetic = (syntheticName: string, predicate: FlowPopulationPredicate): string => {
        const syntheticId = `wsp-pop-${++tree.counter}`;
        // Sibling names under the root must be unique or the tree
        // refuses to validate — two expansions can mint the same
        // operand name, and an original root child can already carry
        // it. Number the collisions ("R (CD4) 2", …) against every
        // reserved original and every synthetic minted so far.
        let uniqueName = syntheticName;
        for (let n = 2; tree.reservedRootNames.has(uniqueName); n++) uniqueName = `${syntheticName} ${n}`;
        tree.reservedRootNames.add(uniqueName);
        tree.populations.push({ id: syntheticId, name: uniqueName, parentId: tree.rootId, predicate });
        return syntheticId;
      };
      const predicate = readGatePredicate(tree.state, gateEl, name, registerSynthetic);
      if (predicate) {
        // eventsInside="0": the population selects events OUTSIDE its
        // gate. Preserve the complement within the parent population
        // (the population mask ANDs its parent, so NOT(inside) over a
        // root-parented synthetic is exactly outside-within-parent)
        // instead of silently returning the opposite selection.
        if (gateEl.attrs.eventsInside === "0" || gateEl.attrs.eventsInside === "false") {
          const insideId = registerSynthetic(`${name} (inside)`, predicate);
          pop.predicate = { kind: "boolean", op: "not", populationIds: [insideId] };
        } else {
          pop.predicate = predicate;
        }
      }
    }
  }
  tree.populations.push(pop);
  const subs = childOf(node, "Subpopulations");
  if (subs) {
    for (const child of subs.children) {
      if (["Population", "AndNode", "OrNode", "NotNode"].includes(child.tag)) {
        readPopulationNode(tree, child, id, path);
      }
    }
  }
}

// ── Entry point ───────────────────────────────────────────────────────────

/** Parse a FlowJo v10 `.wsp` workspace into sample references.
 *  Throws only when the XML itself is unreadable or the root is not a
 *  Workspace; per-sample problems land in `warnings`. */
export function parseFlowWorkspace(xml: string): ParseFlowWorkspaceResult {
  const root = parseXml(xml);
  if (root.tag !== "Workspace") {
    throw new Error(`Cannot read .wsp workspace: root element is <${root.tag}>, not <Workspace>.`);
  }
  const warnings: string[] = [];
  const samples: ParsedWorkspaceSample[] = [];
  const sampleList = childOf(root, "SampleList");
  const sampleNodes = sampleList ? childrenOf(sampleList, "Sample") : [];
  if (!sampleNodes.length) warnings.push("The workspace lists no samples (no SampleList/Sample).");

  sampleNodes.forEach((sampleEl, index) => {
    const dataSet = childOf(sampleEl, "DataSet");
    const sourcePath = sourcePathFromUri(dataSet?.attrs.uri);
    const sampleNode = childOf(sampleEl, "SampleNode");
    const name =
      sampleNode?.attrs.name ||
      sourcePath.split(/[\\/]/).pop() ||
      `Sample ${index + 1}`;
    // Keywords: $PnN/$PnS/$PnR/$PnB, $TOT, $CYT, $TIMESTEP. Names match
    // case-insensitively and ignore surrounding space, like FCS TEXT keys.
    const keywords = new Map<string, string>();
    const keywordsEl = childOf(sampleEl, "Keywords");
    if (keywordsEl) {
      for (const kw of childrenOf(keywordsEl, "Keyword")) {
        if (!kw.attrs.name) continue;
        const key = kw.attrs.name.trim().toUpperCase();
        const value = kw.attrs.value ?? "";
        if (keywords.has(key)) {
          // Sweep 134: "the last value is kept" was false for every
          // repeat but the final one (three occurrences warned twice,
          // the first naming a value the third then replaced).
          warnings.push(`Sample "${name}": duplicate Keyword "${key}" — the later value "${value}" replaces the earlier one.`);
        }
        keywords.set(key, value);
      }
    }
    const parameters: FlowParameterMeta[] = [];
    // $PAR bounds the list: FlowJo appends Comp- parameters past it
    // ($P16N..$P23N in the 8-color ICS workspace, $PAR=15). A missing
    // $PnN inside the bound skips that number only — breaking there
    // silently truncates every later parameter. Sweep 131: iterate
    // the $PnN keys actually present (sorted, filtered to $PAR)
    // instead of counting 1..bound — a hostile $P1000000000N made
    // the counting walk spin a billion iterations on a one-key file.
    let parCount = num(keywords.get("$PAR"));
    // Plane16b-C: a $PAR below 1 contradicts the $PnN keywords the
    // file carries — honouring it dropped every parameter silently
    // (an empty parameter list, no warning). Ignore the bogus
    // bound and read the keys present, saying so.
    if (parCount !== undefined && parCount < 1) {
      warnings.push(
        `Sample "${name}": $PAR=${parCount} lists no parameters — reading the $PnN keywords present instead.`,
      );
      parCount = undefined;
    }
    const namedIndices: number[] = [];
    // Plane16b-C: remember the spelling each index actually arrived
    // under ($P01N vs $P1N). Looking values up by the canonical
    // $P<n>N spelling alone dropped a parameter keyed only as
    // $P01N (and its $P01S/$P01B companions with it).
    // Sweep 133: one pre-pass over the keywords (the companion
    // lookup used to rescan the whole map with a regex per
    // parameter — quadratic on a many-keyword file). The pre-pass
    // records, per parameter index, the first spelling seen, every
    // distinct $PnN value, and the first value per (index, suffix)
    // for third-spelling companions ($P001S). Precedence is
    // unchanged for companions: canonical $P<n><suffix> first, then
    // the index's own first-seen spelling, then the first spelling
    // of any form. For the NAME itself, conflicting duplicate
    // spellings ($P01N="CD3" beside $P1N="CD4") previously resolved
    // first-seen-wins while companions resolved canonical-first, so
    // the name and its stain/range/bits could describe different
    // parameters depending on keyword order; the canonical $P<n>N
    // name now wins like the companions, and a conflict warns.
    const nameKeyByIndex = new Map<number, string>();
    const nameValuesByIndex = new Map<number, string[]>();
    const firstCompanionByIndexSuffix = new Map<string, string>();
    for (const [key, value] of keywords) {
      const m = /^\$P(\d+)([NSRB])$/.exec(key);
      if (!m) continue;
      const nParam = Number(m[1]);
      const suffix = m[2];
      const companionKey = `${nParam}:${suffix}`;
      // First NON-EMPTY spelling: an empty canonical ($P1S="") must
      // not shadow a filled duplicate ($P01S="FITC") — sweep 134.
      if (value.trim() && !firstCompanionByIndexSuffix.has(companionKey)) {
        firstCompanionByIndexSuffix.set(companionKey, value);
      }
      if (suffix !== "N") continue;
      if (nParam < 1 || (parCount !== undefined && nParam > parCount)) continue;
      if (!nameKeyByIndex.has(nParam)) {
        nameKeyByIndex.set(nParam, key);
        namedIndices.push(nParam);
      }
      const values = nameValuesByIndex.get(nParam) ?? [];
      // Sweep 135: whitespace-only is empty here too — it must not
      // count as a distinct (conflicting) name.
      if (value.trim() && !values.includes(value)) values.push(value);
      nameValuesByIndex.set(nParam, values);
    }
    namedIndices.sort((a, b) => a - b);
    for (const nParam of namedIndices) {
      const nameKey = nameKeyByIndex.get(nParam)!;
      const canonicalName = keywords.get(`$P${nParam}N`);
      const distinctNames = nameValuesByIndex.get(nParam) ?? [];
      // Sweep 135: a whitespace-only canonical name ($P1N=" ")
      // beside a filled duplicate ($P01N="CD4") is empty, like the
      // companions below — truthiness kept the blank name and
      // warned of a conflict.
      const paramName = canonicalName?.trim() ? canonicalName : distinctNames.find((v) => v.trim());
      if (!paramName) continue;
      if (distinctNames.length > 1) {
        warnings.push(
          `Sample "${name}": parameter ${nParam} is named conflictingly by duplicate keyword spellings (${distinctNames
            .map((v) => `"${v}"`)
            .join(", ")}) — using "${paramName}"${canonicalName?.trim() && paramName === canonicalName ? ` from the canonical $P${nParam}N spelling` : ""}.`,
        );
      }
      const companion = (suffix: string) => {
        const canonical = keywords.get(`$P${nParam}${suffix}`);
        const bySpelling = keywords.get(nameKey.replace(/N$/, suffix));
        // A third spelling ($P001S) matches neither: the pre-pass
        // first value for this (index, suffix), O(1).
        const anySpelling = firstCompanionByIndexSuffix.get(`${nParam}:${suffix}`);
        // Sweep 134: an empty canonical companion ($P1S="") beside a
        // filled duplicate spelling ($P01S="FITC") dropped the stain,
        // while the name above rescues the same shape ($P1N="" beside
        // $P01N="CD4" reads CD4). An empty value carries no stain /
        // range / bits, so the first non-empty spelling wins, in the
        // same precedence order.
        return [canonical, bySpelling, anySpelling].find((v) => v?.trim()) ?? canonical ?? bySpelling ?? anySpelling;
      };
      const stain = companion("S")?.trim() || undefined;
      const range = num(companion("R"));
      const bits = num(companion("B"));
      parameters.push({
        name: paramName,
        ...(stain ? { stain } : {}),
        ...(range !== undefined && range > 0 ? { range } : {}),
        ...(bits !== undefined && bits > 0 ? { bits } : {}),
      });
    }
    const matrixEl = childOf(sampleEl, "spilloverMatrix");
    const compPrefix = matrixEl?.attrs.prefix ?? "";
    // Compensation reads first: its fluorochrome names seed the alias
    // lookup `readTransforms` resolves Comp- names against, before a
    // keyword-less sample's parameter list is inferred below.
    const compensation = readCompensation(matrixEl, warnings, name);
    const state: SampleReadState = {
      sampleName: name,
      parameters,
      compNames: compensation?.fluorochromes ?? [],
      compPrefix,
      transformsByParam: new Map(),
      warnings,
    };
    const transforms = readTransforms(sampleEl, state);
    if (!parameters.length) {
      // Fall back to the transform/compensation parameter names so the
      // sample is still holdable; the FCS import supplies the truth.
      const names = new Set<string>([
        ...transforms.map((t) => t.parameter),
        ...(compensation?.fluorochromes ?? []),
      ]);
      for (const paramName of names) parameters.push({ name: paramName });
      if (parameters.length) {
        warnings.push(`Sample "${name}": no $PnN keywords — parameters inferred from transforms/compensation.`);
      }
    }
    // Population tree under SampleNode/Subpopulations, with a root.
    const rootId = `wsp-pop-root-${index + 1}`;
    // Reserve every original root-child name up front (the same
    // `(unnamed)` fallback readPopulationNode applies), so a
    // synthetic minted early cannot collide with a later original.
    const rootSubs = sampleNode ? childOf(sampleNode, "Subpopulations") : undefined;
    const reservedRootNames = new Set(
      (rootSubs?.children ?? [])
        .filter((c) => ["Population", "AndNode", "OrNode", "NotNode"].includes(c.tag))
        .map((c) => c.attrs.name ?? "(unnamed)"),
    );
    const tree: TreeReadState = {
      state,
      rootId,
      reservedRootNames,
      populations: [{ id: rootId, name: "root", parentId: null }],
      counts: {},
      idByPath: new Map(),
      counter: 0,
      pendingBooleans: [],
    };
    const rootCount = num(sampleNode?.attrs.count);
    if (rootCount !== undefined) tree.counts[rootId] = rootCount;
    const subs = sampleNode ? childOf(sampleNode, "Subpopulations") : undefined;
    if (subs) {
      for (const child of subs.children) {
        if (["Population", "AndNode", "OrNode", "NotNode"].includes(child.tag)) {
          readPopulationNode(tree, child, rootId, "");
        }
      }
    }
    for (const pending of tree.pendingBooleans) {
      const populationIds = pending.paths
        .map((path) => tree.idByPath.get(path))
        .filter((id): id is string => !!id);
      const pop = tree.populations.find((p) => p.id === pending.id);
      if (!pop) continue;
      // Arity/duplicates are enforced here, matching the persistence
      // reader and validateGatingTree: an unchecked NOT-with-two would
      // silently ignore an operand, and arity/duplicate violations
      // would drop on reload, widening the population to its parent.
      const refuse = (reason: string) =>
        warnings.push(
          `Sample "${name}": boolean gate "${pending.name}" ${reason} — kept without a predicate.`,
        );
      if (populationIds.length !== pending.paths.length || !populationIds.length) {
        refuse(`references unknown populations (${pending.paths.join(", ")})`);
        continue;
      }
      if (new Set(populationIds).size !== populationIds.length) {
        refuse(`lists a Dependent more than once (${pending.paths.join(", ")})`);
        continue;
      }
      if (pending.op === "not" && populationIds.length !== 1) {
        refuse(`is a NOT over ${populationIds.length} populations — NOT takes exactly one`);
        continue;
      }
      if (pending.op !== "not" && populationIds.length < 2) {
        refuse(
          `is an ${pending.op.toUpperCase()} over ${populationIds.length} population(s) — AND / OR need at least two`,
        );
        continue;
      }
      pop.predicate = { kind: "boolean", op: pending.op, populationIds };
    }
    // A Dependent naming the node itself, a descendant, or (through
    // other booleans) back to itself is a gating cycle that throws at
    // evaluation. Parent edges alone form a tree, so any cycle runs
    // through a boolean predicate — drop those predicates, with a
    // warning, rather than importing a tree that cannot evaluate.
    {
      const byId = new Map(tree.populations.map((p) => [p.id, p]));
      const inCycle = new Set<string>();
      const visiting: string[] = [];
      const done = new Set<string>();
      // Iterative form of the recursive DFS below: a shallow workspace
      // can chain sibling NOT gates B1 → B2 → … → Bn → L, and one call
      // frame per dependency overflows the stack (RangeError) where
      // the file is valid. The explicit stack visits in the same
      // order (parent first, then boolean operands in order) with the
      // same visiting-stack cycle marking, so verdicts are identical.
      const childrenOfId = (id: string): string[] => {
        const pop = byId.get(id);
        if (!pop) return [];
        const kids: string[] = [];
        if (pop.parentId !== null) kids.push(pop.parentId);
        if (pop.predicate?.kind === "boolean") kids.push(...pop.predicate.populationIds);
        return kids;
      };
      interface VisitFrame {
        id: string;
        kids: string[];
        next: number;
        entered: boolean;
      }
      for (const p of tree.populations) {
        if (done.has(p.id)) continue;
        const stack: VisitFrame[] = [{ id: p.id, kids: childrenOfId(p.id), next: 0, entered: false }];
        while (stack.length) {
          const frame = stack[stack.length - 1];
          if (!frame.entered) {
            frame.entered = true;
            if (done.has(frame.id)) {
              stack.pop();
              continue;
            }
            const at = visiting.indexOf(frame.id);
            if (at >= 0) {
              visiting.slice(at).forEach((cycleId) => inCycle.add(cycleId));
              stack.pop();
              continue;
            }
            if (!byId.get(frame.id)) {
              stack.pop();
              continue;
            }
            visiting.push(frame.id);
          }
          if (frame.next < frame.kids.length) {
            const kid = frame.kids[frame.next++];
            stack.push({ id: kid, kids: childrenOfId(kid), next: 0, entered: false });
          } else {
            stack.pop();
            visiting.pop();
            done.add(frame.id);
          }
        }
      }
      for (const pop of tree.populations) {
        if (inCycle.has(pop.id) && pop.predicate?.kind === "boolean") {
          warnings.push(
            `Sample "${name}": boolean gate "${pop.name}" references itself or a descendant — kept without a predicate.`,
          );
          delete pop.predicate;
        }
      }
    }
    const eventCount = num(keywords.get("$TOT")) ?? rootCount ?? 0;
    // $TIMESTEP (seq 715): the writer records it so the tick scale
    // survives the workspace; read it back (positive finite only, the
    // same rule as the FCS reader) or a later FCS export writes
    // seconds with no keyword and re-import double-scales Time.
    const timeStepRaw = keywords.get("$TIMESTEP");
    const timeStep = num(timeStepRaw);
    if (timeStepRaw !== undefined && !(timeStep !== undefined && timeStep > 0)) {
      warnings.push(
        `Sample "${name}": $TIMESTEP ${JSON.stringify(timeStepRaw)} is not a positive number — ignored.`,
      );
    }
    const sample: FlowSampleRef = {
      sampleId: `wsp-sample-${index + 1}`,
      sourcePath,
      sourceKind: "fcs",
      name,
      eventCount,
      parameters,
      ...(timeStep !== undefined && timeStep > 0 ? { timeStep } : {}),
      ...(keywords.get("$CYT") ? { instrument: keywords.get("$CYT") } : {}),
      ...(compensation ? { compensation } : {}),
      ...(transforms.length ? { transforms } : {}),
      ...(tree.populations.length > 1 ? { gating: { populations: tree.populations } } : {}),
    };
    samples.push({ sample, counts: tree.counts });
  });

  return {
    ...(root.attrs.version ? { version: root.attrs.version } : {}),
    ...(root.attrs.flowJoVersion ? { flowJoVersion: root.attrs.flowJoVersion } : {}),
    samples,
    warnings,
  };
}
