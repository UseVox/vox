import "./data/registerSources";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./priorities.css";
import App from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
