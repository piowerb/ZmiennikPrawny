
  import { createRoot } from "react-dom/client";
  import App from "./app/App.tsx";
  import "./styles/index.css";

  // iPhone/iPad ignoruje „user-scalable=no”, więc gest szczypania blokujemy osobno.
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, e => e.preventDefault(), { passive: false });
  }

  createRoot(document.getElementById("root")!).render(<App />);