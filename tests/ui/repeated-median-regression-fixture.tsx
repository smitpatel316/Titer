import { useState } from "react"; import { createRoot } from "react-dom/client"; import { RepeatedMedianRegressionPanel } from "../../src/components/repeated-median-regression-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><RepeatedMedianRegressionPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
