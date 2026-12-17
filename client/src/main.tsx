import React from "react";
import ReactDOM from "react-dom/client";
import App from "./Workspace";
import { ResetPassword } from "./ResetPassword";
import "./styles.css";
import { applyAppearance, loadAppearance } from "./appearance";
import { applyTheme, loadTheme } from "./components";

const initialTheme = loadTheme();
applyTheme(initialTheme);
applyAppearance(loadAppearance(), initialTheme);

const resetting = location.pathname === "/redefinir-senha";
const resetToken = resetting ? location.hash.slice(1) : "";
if (resetting) history.replaceState(null, '', location.pathname);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {resetting ? <ResetPassword token={resetToken} /> : <App />}
  </React.StrictMode>
);
