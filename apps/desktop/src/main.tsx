import { QueryClientProvider } from "@tanstack/react-query";
import { HotkeysProvider } from "@usehotkeys/react";
import { ThemeProvider } from "next-themes";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { hotkeys } from "#lib/hotkeys";
import { queryClient } from "#lib/query-client";
import { translator } from "#lib/translator";
import { loadOwnTypefaces } from "#lib/typefaces";
import { provideTypefaces } from "@mora/visualization";

import { App } from "./app";

import "./globals.css";

const container = document.getElementById("root");
if (!container) throw new Error("The #root element is missing");

await translator.init();
provideTypefaces(loadOwnTypefaces);

createRoot(container).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" disableTransitionOnChange>
        <HotkeysProvider hotkeys={hotkeys}>
          <App />
        </HotkeysProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
