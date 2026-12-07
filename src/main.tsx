import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { LucideProvider } from "lucide-react";
import { MotionConfig } from "framer-motion";
import { applyInterfacePreferences, useInterfacePreferences } from "./hooks/useInterfacePreferences";
import "./styles/globals.css";

applyInterfacePreferences();

function StudioRoot() {
  const { reduceMotion } = useInterfacePreferences();
  return <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>
    <LucideProvider size={18} strokeWidth={1.75}><App /></LucideProvider>
  </MotionConfig>;
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <StudioRoot />
  </React.StrictMode>,
);
