// Seq 943: the in-app validation link, exercised on the mocked bridge.
// The harness mirrors the two real surfaces that name the page — the
// About credits lines (src/menus.ts ABOUT_CREDITS, and the hyperlink in
// src-tauri/Credits.rtf) and the Help menu entry — and drives the real
// openLink("validation") from src/native.ts, which the mock records.
// The Tauri mock MUST load first (see tauri-internals-mock.ts).
import "./tauri-internals-mock";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { openLink } from "../../src/native";
import "../../src/styles.css";

function ValidationHarness() {
  const [opened, setOpened] = useState(false);
  return (
    <main>
      <section aria-labelledby="about-title">
        <h1 id="about-title">About Titer</h1>
        <p>Scientific data analysis, simplified.</p>
        <p>
          Validation Results: <span>https://titer.smitpatel.net/validation.html</span>
        </p>
        <p>Buy Me a Coffee: https://www.buymeacoffee.com/smitpatel316</p>
      </section>
      <button
        type="button"
        onClick={() => {
          openLink("validation");
          setOpened(true);
        }}
      >
        Validation Results
      </button>
      {opened ? <p role="status">Opened validation results</p> : null}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<ValidationHarness />);
