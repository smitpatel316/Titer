import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AndersonDarlingNormalityPanel } from "../../src/components/anderson-darling-normality-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><AndersonDarlingNormalityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
