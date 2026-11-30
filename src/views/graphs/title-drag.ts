// Dragging the title of `axis` (as drawn) away from its axis or toward it: its `gap` from
// the tick labels, within `limits`, screen pixels divided by `zoom`, Plotly redrawing it as
// it goes; committed on release. A press that doesn't move is a `click`.
import * as React from "react";
import { clamp, type Limits } from "../../store/types";
import { trackPointer } from "../../ui/pointer";
import { setTitleGap } from "./plotly";

export function dragTitleGap(
  el: HTMLElement,
  e: React.MouseEvent,
  axis: "x" | "y",
  gap: number,
  limits: Limits,
  zoom: number,
  commit: (gap: number) => void,
  click: () => void,
) {
  const start = axis === "x" ? e.clientY : e.clientX;
  let next = gap;
  let moved = false;
  trackPointer(
    (ev) => {
      const away = axis === "x" ? ev.clientY - start : start - ev.clientX;
      moved ||= Math.abs(away) > 3;
      const now = clamp(Math.round(gap + away / zoom), limits);
      if (now !== next) void setTitleGap(el, axis, (next = now));
    },
    (cancelled) => {
      if (!moved) click();
      else if (!cancelled && next !== gap) commit(next);
    },
  );
}
