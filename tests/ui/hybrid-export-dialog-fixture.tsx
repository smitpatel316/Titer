import { createRoot } from "react-dom/client";
import { HybridExportDialog } from "../../src/components/hybrid-export-dialog";

// A real 1x1 PNG (sweep 176 validates full chunk structure + CRCs).
const PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";
const params = new URLSearchParams(window.location.search);
const bad = params.get("mode") === "bad";

function Fixture() {
  return (
    <main>
      <HybridExportDialog
        open
        onClose={() => undefined}
        pointCount={50_000}
        vectorSvg={
          bad
            ? '<svg viewBox="0 0 100 100"><script>alert(1)</script></svg>'
            : '<svg viewBox="0 0 100 100"><g class="points"><circle cx="1" cy="1" r="1"/></g><text>X</text></svg>'
        }
        rasterPngBase64={PNG_B64}
        plotBox={{ x: 10, y: 10, width: 80, height: 80 }}
      />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
