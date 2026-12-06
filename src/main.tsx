import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { LucideProvider } from "lucide-react";
import { MotionConfig } from "framer-motion";
import "./styles/globals.css";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <LucideProvider size={18} strokeWidth={1.65}>
        <App />
      </LucideProvider>
    </MotionConfig>
  </React.StrictMode>,
);
