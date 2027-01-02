import { QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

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
        <App />
      </ThemeProvider>
    </QueryClientProvider>
  </StrictMode>,
);
