import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { installAuthInterceptor } from "./api/authInterceptor";
import { installResponseCache } from "./api/responseCache";

// Order matters: the cache wraps the auth interceptor, so cached GETs
// still went out with the token the first time.
installAuthInterceptor();
installResponseCache();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
