import { useState } from "react"; import { createRoot } from "react-dom/client"; import { BrierSkillScorePanel } from "../../src/components/brier-skill-score-panel";
function Fixture() { const [created, setCreated] = useState("none"); return <main className="p-4"><BrierSkillScorePanel onCreateTable={(t) => setCreated(t.columns.join(","))} /><p id="created">{created}</p></main>; }
createRoot(document.getElementById("root")!).render(<Fixture />);
