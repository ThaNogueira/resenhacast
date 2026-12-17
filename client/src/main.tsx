import React from "react";
import ReactDOM from "react-dom/client";
import App from "./Workspace";
import "./styles.css";
import { applyAppearance, loadAppearance } from "./appearance";
import { applyTheme, loadTheme } from "./components";

const initialTheme = loadTheme();
applyTheme(initialTheme);
applyAppearance(loadAppearance(), initialTheme);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
