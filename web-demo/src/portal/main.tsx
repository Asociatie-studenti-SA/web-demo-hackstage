import React from "react";
import { createRoot } from "react-dom/client";
import { PortalApp } from "./PortalApp.tsx";

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <PortalApp />
    </React.StrictMode>,
  );
}
