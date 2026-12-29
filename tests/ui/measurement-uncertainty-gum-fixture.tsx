import { useState } from "react"; import { createRoot } from "react-dom/client"; import { MeasurementUncertaintyGumPanel } from "../../src/components/measurement-uncertainty-gum-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><MeasurementUncertaintyGumPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
