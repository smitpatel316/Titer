import { useState } from "react";
import { createRoot } from "react-dom/client";
import { WesternBlotDialog } from "../../src/components/western-blot-dialog";
import type { WesternLaneInput } from "../../src/lib/western-blot-norm";

const LANES: WesternLaneInput[] = [
  { lane: "L1", group: "Control", targetIntensity: 110, targetBg: 10, loadingIntensity: 105, loadingBg: 5 },
  { lane: "L2", group: "Treated", targetIntensity: 210, targetBg: 10, loadingIntensity: 105, loadingBg: 5 },
  { lane: "L3", group: "Treated", targetIntensity: 410, targetBg: 10, loadingIntensity: 205, loadingBg: 5 },
];

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <WesternBlotDialog
        open
        onClose={() => undefined}
        lanes={LANES}
        defaultControlGroup="Control"
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
