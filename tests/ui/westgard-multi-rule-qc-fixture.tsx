import { useState } from "react"; import { createRoot } from "react-dom/client"; import { WestgardMultiRuleQcPanel } from "../../src/components/westgard-multi-rule-qc-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><WestgardMultiRuleQcPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
