import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CopyNumberLog2Panel } from "../../src/components/copy-number-log2-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CopyNumberLog2Panel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
