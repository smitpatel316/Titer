import { useState } from "react"; import { createRoot } from "react-dom/client"; import { PowerAucHanleyMcneilPanel } from "../../src/components/power-auc-hanley-mcneil-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><PowerAucHanleyMcneilPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
