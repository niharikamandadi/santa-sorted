import { Amplify } from "aws-amplify";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/caprasimo/400.css";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "@fontsource/mukta/700.css";
import "@aws-amplify/ui-react/styles.css";
import "./styles.css";
import { App } from "./App";

// Amplify writes amplify_outputs.json (the backend's addresses) when it deploys.
// A glob import gives an empty result, not a build error, while it doesn't exist.
const outputs = Object.values(
  import.meta.glob("../amplify_outputs.json", { eager: true, import: "default" }),
)[0] as Parameters<typeof Amplify.configure>[0] | undefined;

if (outputs) Amplify.configure(outputs);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App backendReady={outputs !== undefined} />
  </StrictMode>,
);
