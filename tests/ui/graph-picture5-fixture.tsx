// Plane5 lane B visual fixture: a synthetic quadrant picture (red,
// green, blue, yellow) exposed as a data URL, so the spec can run the
// real export-prepare pass in-browser and render its layout with Plotly
// — the same layout every graph export format consumes.
import * as React from "react";
import { createRoot } from "react-dom/client";
import "../../src/styles.css";

function Harness() {
  React.useEffect(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 200;
    canvas.height = 100;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#e11d48";
    ctx.fillRect(0, 0, 100, 50);
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(100, 0, 100, 50);
    ctx.fillStyle = "#2563eb";
    ctx.fillRect(0, 50, 100, 50);
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(100, 50, 100, 50);
    (window as unknown as { __picSrc: string }).__picSrc = canvas.toDataURL("image/png");
  }, []);
  return <div data-testid="ready">picture fixture ready</div>;
}

createRoot(document.getElementById("root")!).render(<Harness />);
