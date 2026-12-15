// Lane B (plane4/postland-legs) fixture for seq 782: the REAL AppShell
// (same provider stack as src/main.tsx) so the web Undo/Redo key routing
// installed in app-shell.tsx runs against the live project store.
// The default blank project holds one Column table ("Data 1" or the
// store's default name); the spec renames it through the sidebar's own
// editor (public UI path), then drives Ctrl/Cmd+Z at the document.
import React from "react";
import { createRoot } from "react-dom/client";
import { AppShell } from "../../src/components/app-shell";
import { LayoutProvider } from "../../src/store/use-layout";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider } from "../../src/store/use-project-store";
import "../../src/styles.css";

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ProjectProvider>
      <LayoutProvider>
        <AiChatProvider>
          <AppShell />
        </AiChatProvider>
      </LayoutProvider>
    </ProjectProvider>
  </React.StrictMode>,
);
