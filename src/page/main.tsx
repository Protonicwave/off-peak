/* node:coverage disable */ // Only wires together parts that have their own tests.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./page.css";

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
