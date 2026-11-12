import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { AnalyticsConsent } from "./analytics";
import { App } from "./App";
import "./styles.css";
import "./workspace.css";
import "./explore.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("root container is missing from index.html");
}

createRoot(container).render(
  <StrictMode>
    <App />
    <AnalyticsConsent />
  </StrictMode>,
);
