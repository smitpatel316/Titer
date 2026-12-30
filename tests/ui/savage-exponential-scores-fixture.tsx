import { useState } from "react"; import { createRoot } from "react-dom/client"; import { SavageExponentialScoresPanel } from "../../src/components/savage-exponential-scores-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><SavageExponentialScoresPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
