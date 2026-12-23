import { render } from "preact";
import { App } from "./App";
import "./styles/tokens.css";
import "./styles/themes.css";
import "./styles/features.css";

// Reduce heavy backdrop-filter work on constrained devices or data-saver mode
try {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  const lowCores = typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 4;
  if (lowCores || nav.connection?.saveData) {
    document.documentElement.classList.add("low-perf");
  }
} catch {
  // ignore
}

render(<App />, document.getElementById("app")!);
