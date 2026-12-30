import { useState } from "react"; import { createRoot } from "react-dom/client"; import { CoxStuartTrendSignPanel } from "../../src/components/cox-stuart-trend-sign-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><CoxStuartTrendSignPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
