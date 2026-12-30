import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BuishandRangeChangepointPanel } from "../../src/components/buishand-range-changepoint-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BuishandRangeChangepointPanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
