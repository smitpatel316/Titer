// Drawing objects in exported images (seq 418): the text/shape/picture
// objects on a graph or figure sheet (seq 238) are a DOM layer over the
// sheet, and the exporters render the Plotly figure / the figure
// composition — never that layer — so objects used to vanish silently
// from every exported file while print kept them. This module is the
// one place that turns the objects into export content, in the sheet's
// own px (a graph sheet's px are its graph size; a figure sheet's are
// points, inches × 72 — see the views):
//
// - A graph's objects merge into the export layout as Plotly paper
//   shapes/annotations/images (`withDrawingObjects`), so every format
//   derived from that figure carries them: PNG/JPEG/SVG directly,
//   TIFF/BMP from the PNG, PDF/EPS from the SVG (a picture makes the
//   vector converters refuse — PDF falls back to raster, EPS surfaces
//   the error — never a silent drop), and the clipboard, Office, MCP,
//   script and Export All paths that reuse those renders. Grayscale
//   walks the merged layout's colours like the graph's own
//   (`recolorFigure`); a picture's pixels stay as they are, as an image
//   panel's do.
// - A figure's objects draw on the raster canvas (`drawDrawingObjects`)
//   and into the composed SVG (`drawingObjectsSvg`), over the panels,
//   where the DOM layer sits.
//
// Stacking: array order is kept within each kind. On a graph, Plotly
// layers images under shapes under annotations, so interleaving across
// kinds is not preserved there; on a figure the order is exact.
import { DEFAULT_GRAPH_OPTIONS, type DrawingObject, type ProjectNode } from "../store/types";
import { normalizeRotationDeg, objectCenter, rotatePoint, rotatedCorners } from "./layout-objects";
import { defaultFontFamily, loadDefaultFont } from "./preferences";
import { grayString, parseColor } from "./vector-export";

type Size = { width: number; height: number };

/** A sheet's drawing objects with the sheet size their px are measured
 *  against — what an exporter needs to place them. */
export interface DrawingObjectsExport {
  objects: DrawingObject[];
  sheet: Size;
}

/** A graph node's objects for export: its sheet is the graph's own size
 *  (the sheet the view draws, `options.width` × `options.height`). */
export function graphDrawingObjectsExport(node: ProjectNode): DrawingObjectsExport {
  return {
    objects: node.drawingObjects ?? [],
    sheet: {
      width: node.graphOptions?.width ?? DEFAULT_GRAPH_OPTIONS.width,
      height: node.graphOptions?.height ?? DEFAULT_GRAPH_OPTIONS.height,
    },
  };
}

const ink = (o: DrawingObject) => o.color ?? "#000000";
const stroke = (o: DrawingObject) => o.strokeWidth ?? 1.5;
const fontSize = (o: DrawingObject) => o.fontSize ?? 14;
const fill = (o: DrawingObject) => (o.fill && o.fill !== "none" ? o.fill : "rgba(0,0,0,0)");

/** A line/arrow's ends in sheet px, as the DOM layer draws them: inset
 *  2 px from the box, rising (bottom-left to top-right) unless flipped.
 *  A rotated object's ends rotate with it (seq 417), so every renderer
 *  that draws from these ends agrees with the sheet. */
function lineEnds(o: DrawingObject): { tail: { x: number; y: number }; head: { x: number; y: number } } {
  const tail = { x: o.x + 2, y: o.y + (o.flip ? 2 : o.height - 2) };
  const head = { x: o.x + o.width - 2, y: o.y + (o.flip ? o.height - 2 : 2) };
  const deg = normalizeRotationDeg(o.rotation);
  if (!deg) return { tail, head };
  const c = objectCenter(o);
  return { tail: rotatePoint(tail, c, deg), head: rotatePoint(head, c, deg) };
}

/** A paper-fraction SVG path through sheet-px points (a rotated rect's
 *  corners, a rotated ellipse's rim): Plotly has no rotated rect/circle
 *  shape, so the path is the exact outline the sheet draws. */
function paperPath(points: { x: number; y: number }[], px: (x: number) => number, py: (y: number) => number): string {
  return points.map((p, i) => `${i === 0 ? "M" : "L"}${px(p.x)},${py(p.y)}`).join("") + "Z";
}

/** A rotated ellipse's rim: 64 points on the ellipse, turned with it. */
function ellipseRim(o: DrawingObject): { x: number; y: number }[] {
  const c = objectCenter(o);
  const deg = normalizeRotationDeg(o.rotation);
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const p = { x: c.x + Math.cos(a) * (o.width / 2), y: c.y + Math.sin(a) * (o.height / 2) };
    points.push(deg ? rotatePoint(p, c, deg) : p);
  }
  return points;
}

/** The export layout with the sheet's drawing objects merged in, drawn
 *  at `draw` px: positions as paper fractions (so they hold at any
 *  export size/resolution), font and stroke px scaled by the draw
 *  size against the sheet. No objects: the layout itself, untouched. */
export function withDrawingObjects<T extends object>(
  layout: T,
  objects: DrawingObjectsExport | undefined,
  draw: Size,
): T {
  if (!objects?.objects.length) return layout;
  const { sheet } = objects;
  const scale = draw.width / sheet.width;
  const px = (x: number) => x / sheet.width;
  const py = (y: number) => 1 - y / sheet.height;
  const shapes: unknown[] = [];
  const annotations: unknown[] = [];
  const images: unknown[] = [];
  for (const o of objects.objects) {
    const name = `drawing-object:${o.id}`;
    switch (o.kind) {
      case "text":
        if (!o.text) break;
        annotations.push({
          name,
          xref: "paper",
          yref: "paper",
          x: px(o.x),
          y: py(o.y),
          xanchor: "left",
          yanchor: "top",
          align: "left",
          // The box the DOM layer wraps in, at the draw size.
          width: o.width * scale,
          showarrow: false,
          // Plotly reads annotation text as HTML: escape the literal
          // text (a "p < 0.05" must not become a tag), then break lines.
          text: o.text
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/\n/g, "<br>"),
          font: {
            family: defaultFontFamily(loadDefaultFont()),
            size: fontSize(o) * scale,
            color: ink(o),
          },
          // Plotly's textangle runs counter-clockwise on screen, so a
          // clockwise sheet rotation (seq 417) negates it.
          ...(() => {
            const deg = normalizeRotationDeg(o.rotation);
            return deg ? { textangle: -deg } : {};
          })(),
        });
        break;
      case "rect":
      case "ellipse":
        if (normalizeRotationDeg(o.rotation)) {
          // No rotated rect/circle shape exists: the outline as a path
          // (exact corners; the ellipse's rim to 64 points).
          shapes.push({
            type: "path",
            name,
            xref: "paper",
            yref: "paper",
            layer: "above",
            path: paperPath(o.kind === "rect" ? rotatedCorners(o) : ellipseRim(o), px, py),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: fill(o),
          });
        } else
          shapes.push({
            type: o.kind === "rect" ? "rect" : "circle",
            name,
            xref: "paper",
            yref: "paper",
            layer: "above",
            x0: px(o.x),
            x1: px(o.x + o.width),
            y0: py(o.y + o.height),
            y1: py(o.y),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: fill(o),
          });
        break;
      case "line": {
        const { tail, head } = lineEnds(o);
        shapes.push({
          type: "line",
          name,
          xref: "paper",
          yref: "paper",
          layer: "above",
          x0: px(tail.x),
          y0: py(tail.y),
          x1: px(head.x),
          y1: py(head.y),
          line: { color: ink(o), width: stroke(o) * scale },
        });
        break;
      }
      case "arrow": {
        const { tail, head } = lineEnds(o);
        annotations.push({
          name,
          xref: "paper",
          yref: "paper",
          axref: "paper",
          ayref: "paper",
          x: px(head.x),
          y: py(head.y),
          ax: px(tail.x),
          ay: py(tail.y),
          showarrow: true,
          arrowhead: 2,
          arrowsize: 1,
          arrowwidth: stroke(o) * scale,
          arrowcolor: ink(o),
          // No text, the smallest box: the arrow starts where its tail is
          // (as the hand-drawn arrows do — drawings.ts).
          text: "",
          font: { size: 1 },
          borderpad: 0,
        });
        break;
      }
      case "picture": {
        if (!o.src) break;
        // Known graph-export limits (seq 417/425): Plotly layout images
        // cannot rotate or crop, so a rotated/cropped picture exports
        // whole and unrotated here — never dropped. The figure export
        // (SVG/canvas below) and the sheet itself honour both.
        images.push({
          name,
          xref: "paper",
          yref: "paper",
          layer: "above",
          x: px(o.x),
          y: py(o.y),
          xanchor: "left",
          yanchor: "top",
          sizex: o.width / sheet.width,
          sizey: o.height / sheet.height,
          // The DOM layer stretches the picture to its box (object-fill).
          sizing: "stretch",
          source: o.src,
        });
        // A picture's border (seq 425) is a transparent-filled rect over
        // it — shapes layer above images in Plotly.
        if (o.strokeWidth !== undefined)
          shapes.push({
            type: "rect",
            name: `${name}:border`,
            xref: "paper",
            yref: "paper",
            layer: "above",
            x0: px(o.x),
            x1: px(o.x + o.width),
            y0: py(o.y + o.height),
            y1: py(o.y),
            line: { color: ink(o), width: stroke(o) * scale },
            fillcolor: "rgba(0,0,0,0)",
          });
        break;
      }
    }
  }
  const own = layout as { shapes?: unknown[]; annotations?: unknown[]; images?: unknown[] };
  return {
    ...layout,
    ...(shapes.length ? { shapes: [...(own.shapes ?? []), ...shapes] } : {}),
    ...(annotations.length ? { annotations: [...(own.annotations ?? []), ...annotations] } : {}),
    ...(images.length ? { images: [...(own.images ?? []), ...images] } : {}),
  };
}

/** Text wrapped to a box width, as the DOM layer wraps it
 *  (whitespace-pre-wrap, break-words): explicit lines kept, words
 *  packed, a word wider than the box broken by character. `measure`
 *  is the caller's text width at the object's font size. */
export function wrapDrawingText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    const push = () => {
      lines.push(line);
      line = "";
    };
    for (const word of paragraph.split(/(\s+)/)) {
      if (!word) continue;
      // Whitespace at a line's start is the wrap point, not content.
      if (!line && !word.trim()) continue;
      if (line && measure(line + word) > maxWidth) {
        push();
        if (!word.trim()) continue;
      }
      if (!line && measure(word) > maxWidth && word.trim()) {
        // A word wider than the box breaks by character.
        let rest = word;
        while (rest && measure(rest) > maxWidth) {
          let take = 1;
          while (take < rest.length && measure(rest.slice(0, take + 1)) <= maxWidth) take++;
          lines.push(rest.slice(0, take));
          rest = rest.slice(take);
        }
        line = rest;
      } else {
        line += word;
      }
    }
    push();
  }
  return lines;
}

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Where the objects land in the target: sheet px × `scale`, shifted by
 *  the offset (a figure's title strip). `grayscale` turns the inks gray
 *  (a picture's pixels stay, as an image panel's do). */
export interface DrawingObjectsPlace {
  scale: number;
  offsetX: number;
  offsetY: number;
  fontFamily: string;
  grayscale?: boolean;
}

const placedInk = (o: DrawingObject, place: DrawingObjectsPlace) => {
  const color = ink(o);
  if (!place.grayscale) return color;
  const parsed = parseColor(color);
  return parsed ? grayString(parsed) : color;
};
const placedFill = (o: DrawingObject, place: DrawingObjectsPlace) => {
  const color = fill(o);
  if (!place.grayscale || color === "rgba(0,0,0,0)") return color;
  const parsed = parseColor(color);
  return parsed ? grayString(parsed) : color;
};

/** An arrow head's three points in sheet px: the DOM layer's marker
 *  (8 × 8 marker units at the stroke width, tip at the line's end). */
function arrowHead(o: DrawingObject): { x: number; y: number }[] {
  const { tail, head } = lineEnds(o);
  const dx = head.x - tail.x;
  const dy = head.y - tail.y;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const headLen = 8 * stroke(o);
  const half = 4 * stroke(o);
  const base = { x: head.x - ux * headLen, y: head.y - uy * headLen };
  return [head, { x: base.x - uy * half, y: base.y + ux * half }, { x: base.x + uy * half, y: base.y - ux * half }];
}

/** The objects as SVG elements (a figure's composed SVG): sheet
 *  coordinates scaled/offset into the page, in stacking order. Text
 *  wraps by the same 0.6 × font-size estimate the figure legend uses
 *  and clips to its box height, as the DOM layer does. A picture is an
 *  `<image>` — the vector converters refuse it, so a PDF falls back to
 *  raster and EPS errors, never a silent drop. */
export function drawingObjectsSvg(objects: DrawingObject[], place: DrawingObjectsPlace): string {
  const { scale, offsetX, offsetY } = place;
  const X = (x: number) => x * scale + offsetX;
  const Y = (y: number) => y * scale + offsetY;
  const parts: string[] = [];
  for (const o of objects) {
    const color = escapeXml(placedInk(o, place));
    // A rotated object (seq 417) turns about its centre: one SVG
    // transform wraps whatever the object draws, in page coordinates.
    // Line/arrow ends already rotate in `lineEnds`, so they draw flat
    // here and the group carries no transform for them.
    const deg = normalizeRotationDeg(o.rotation);
    const wrap = (el: string) =>
      deg && o.kind !== "line" && o.kind !== "arrow"
        ? `<g transform="rotate(${deg} ${X(o.x + o.width / 2)} ${Y(o.y + o.height / 2)})">${el}</g>`
        : el;
    switch (o.kind) {
      case "text": {
        if (!o.text) break;
        const size = fontSize(o) * scale;
        const lines = wrapDrawingText(o.text, o.width, (s) => s.length * fontSize(o) * 0.6);
        const lineHeight = size * 1.2;
        const shown = lines.slice(0, Math.max(1, Math.floor((o.height * scale) / lineHeight)));
        const tspans = shown
          .map((line, i) => `<tspan x="${X(o.x)}" dy="${i === 0 ? size : lineHeight}">${escapeXml(line)}</tspan>`)
          .join("");
        parts.push(
          wrap(
            `<text x="${X(o.x)}" y="${Y(o.y)}" font-family="${escapeXml(place.fontFamily)}" font-size="${size}" fill="${color}">${tspans}</text>`,
          ),
        );
        break;
      }
      case "rect":
        parts.push(
          wrap(
            `<rect x="${X(o.x)}" y="${Y(o.y)}" width="${o.width * scale}" height="${o.height * scale}" fill="${escapeXml(placedFill(o, place))}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
          ),
        );
        break;
      case "ellipse":
        parts.push(
          wrap(
            `<ellipse cx="${X(o.x + o.width / 2)}" cy="${Y(o.y + o.height / 2)}" rx="${(o.width / 2) * scale}" ry="${(o.height / 2) * scale}" fill="${escapeXml(placedFill(o, place))}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
          ),
        );
        break;
      case "line":
      case "arrow": {
        const { tail, head } = lineEnds(o);
        parts.push(
          `<line x1="${X(tail.x)}" y1="${Y(tail.y)}" x2="${X(head.x)}" y2="${Y(head.y)}" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`,
        );
        if (o.kind === "arrow")
          parts.push(
            `<polygon points="${arrowHead(o)
              .map((p) => `${X(p.x)},${Y(p.y)}`)
              .join(" ")}" fill="${color}"/>`,
          );
        break;
      }
      case "picture": {
        if (!o.src) break;
        const crop = o.crop;
        const boxW = o.width * scale;
        const boxH = o.height * scale;
        // A crop (seq 425): the whole picture drawn at its full-frame
        // size, clipped to the box — the visible part is exactly the
        // cropped region, stretched to the box as the sheet shows it.
        const fullW = crop ? boxW / crop.width : boxW;
        const fullH = crop ? boxH / crop.height : boxH;
        const imgX = crop ? X(o.x) - crop.left * fullW : X(o.x);
        const imgY = crop ? Y(o.y) - crop.top * fullH : Y(o.y);
        const img = `<image href="${escapeXml(o.src)}" x="${imgX}" y="${imgY}" width="${fullW}" height="${fullH}" preserveAspectRatio="none"/>`;
        const clipped = crop
          ? `<clipPath id="drawing-clip-${escapeXml(o.id.replace(/[^A-Za-z0-9_-]/g, "-"))}"><rect x="${X(o.x)}" y="${Y(o.y)}" width="${boxW}" height="${boxH}"/></clipPath><g clip-path="url(#drawing-clip-${escapeXml(o.id.replace(/[^A-Za-z0-9_-]/g, "-"))})">${img}</g>`
          : img;
        const border =
          o.strokeWidth !== undefined
            ? `<rect x="${X(o.x)}" y="${Y(o.y)}" width="${boxW}" height="${boxH}" fill="none" stroke="${color}" stroke-width="${stroke(o) * scale}"/>`
            : "";
        parts.push(wrap(clipped + border));
        break;
      }
    }
  }
  return parts.join("");
}

/** The objects drawn on a canvas (a figure's raster): sheet coordinates
 *  scaled/offset into the canvas, in stacking order, over whatever the
 *  caller already drew. A picture that can't be read leaves its box
 *  blank, like a broken image panel. */
export async function drawDrawingObjects(
  ctx: CanvasRenderingContext2D,
  objects: DrawingObject[],
  place: DrawingObjectsPlace,
): Promise<void> {
  const { scale, offsetX, offsetY } = place;
  const X = (x: number) => x * scale + offsetX;
  const Y = (y: number) => y * scale + offsetY;
  for (const o of objects) {
    ctx.save();
    try {
      // A rotated object (seq 417) renders rotated about its centre, as
      // the sheet draws it; line/arrow ends already carry the rotation.
      const deg = normalizeRotationDeg(o.rotation);
      if (deg && o.kind !== "line" && o.kind !== "arrow") {
        const cx = X(o.x + o.width / 2);
        const cy = Y(o.y + o.height / 2);
        ctx.translate(cx, cy);
        ctx.rotate((deg * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }
      const color = placedInk(o, place);
      switch (o.kind) {
        case "text": {
          if (!o.text) break;
          const size = fontSize(o) * scale;
          ctx.font = `${size}px ${place.fontFamily}`;
          ctx.fillStyle = color;
          ctx.textAlign = "left";
          ctx.textBaseline = "alphabetic";
          const lines = wrapDrawingText(o.text, o.width * scale, (s) => ctx.measureText(s).width);
          const lineHeight = size * 1.2;
          const shown = lines.slice(0, Math.max(1, Math.floor((o.height * scale) / lineHeight)));
          shown.forEach((line, i) => ctx.fillText(line, X(o.x), Y(o.y) + size + i * lineHeight));
          break;
        }
        case "rect":
        case "ellipse": {
          ctx.beginPath();
          if (o.kind === "rect") ctx.rect(X(o.x), Y(o.y), o.width * scale, o.height * scale);
          else
            ctx.ellipse(
              X(o.x + o.width / 2),
              Y(o.y + o.height / 2),
              (o.width / 2) * scale,
              (o.height / 2) * scale,
              0,
              0,
              Math.PI * 2,
            );
          const filled = placedFill(o, place);
          if (filled !== "rgba(0,0,0,0)") {
            ctx.fillStyle = filled;
            ctx.fill();
          }
          ctx.strokeStyle = color;
          ctx.lineWidth = stroke(o) * scale;
          ctx.stroke();
          break;
        }
        case "line":
        case "arrow": {
          const { tail, head } = lineEnds(o);
          ctx.beginPath();
          ctx.moveTo(X(tail.x), Y(tail.y));
          ctx.lineTo(X(head.x), Y(head.y));
          ctx.strokeStyle = color;
          ctx.lineWidth = stroke(o) * scale;
          ctx.stroke();
          if (o.kind === "arrow") {
            const [tip, left, right] = arrowHead(o);
            ctx.beginPath();
            ctx.moveTo(X(tip.x), Y(tip.y));
            ctx.lineTo(X(left.x), Y(left.y));
            ctx.lineTo(X(right.x), Y(right.y));
            ctx.closePath();
            ctx.fillStyle = color;
            ctx.fill();
          }
          break;
        }
        case "picture": {
          if (!o.src) break;
          try {
            const blob = await (await fetch(o.src)).blob();
            const bitmap = await createImageBitmap(blob);
            if (o.crop) {
              // The cropped region stretched to the box (seq 425), as
              // the sheet shows it.
              const sw = o.crop.width * bitmap.width;
              const sh = o.crop.height * bitmap.height;
              ctx.drawImage(
                bitmap,
                o.crop.left * bitmap.width,
                o.crop.top * bitmap.height,
                sw,
                sh,
                X(o.x),
                Y(o.y),
                o.width * scale,
                o.height * scale,
              );
            } else ctx.drawImage(bitmap, X(o.x), Y(o.y), o.width * scale, o.height * scale);
            bitmap.close();
          } catch {
            // A broken picture leaves its box blank.
          }
          if (o.strokeWidth !== undefined) {
            ctx.beginPath();
            ctx.rect(X(o.x), Y(o.y), o.width * scale, o.height * scale);
            ctx.strokeStyle = color;
            ctx.lineWidth = stroke(o) * scale;
            ctx.stroke();
          }
          break;
        }
      }
    } finally {
      ctx.restore();
    }
  }
}
