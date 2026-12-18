import React, { Suspense, lazy } from "react";
import ReactDOM from "react-dom/client";
import App from "./Workspace";
import "./styles.css";
import { applyAppearance, loadAppearance } from "./appearance";
import { applyTheme, loadTheme } from "./components";
import { applyPerformance, loadPerformance } from "./performance";

const ResetPassword = lazy(() =>
  import("./ResetPassword").then((m) => ({ default: m.ResetPassword }))
);

const initialTheme = loadTheme();
applyTheme(initialTheme);
applyAppearance(loadAppearance(), initialTheme);
applyPerformance(loadPerformance());

const resetting = location.pathname === "/redefinir-senha";
const resetToken = resetting ? location.hash.slice(1) : "";
if (resetting) history.replaceState(null, '', location.pathname);

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {resetting ? (
      <Suspense fallback={null}>
        <ResetPassword token={resetToken} />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
