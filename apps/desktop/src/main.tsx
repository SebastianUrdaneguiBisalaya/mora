import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app";

import "./globals.css";

const container = document.getElementById("root");
if (!container) throw new Error("The #root element is missing");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
