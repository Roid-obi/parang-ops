import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { installActorHeaderInterceptor } from "./api/actorInterceptor";

installActorHeaderInterceptor();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
