import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { useGame } from "./store.ts";
import { useSettings } from "./settings.ts";
import "./styles.css";
import "./house.css";
import { grandmaFor, uiLang } from "./strings.ts";
import { setTune } from "./music.ts";

setTune(grandmaFor(uiLang) === "nainai" ? "nainai" : "rosie");

// Start downloading this language's Grandma and her room at once: 奶奶's page never needs Rosie's (docs/17).
for (const href of grandmaFor(uiLang) === "nainai" ? ["/models/house/room_nainai.glb", "/models/house/grandma_nainai.glb"] : ["/models/house/room.glb", "/models/house/grandma.glb"]) {
  const link = document.createElement("link");
  link.rel = "preload";
  link.href = href;
  link.as = "fetch";
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

// Dev only: poke the game state from the browser console, e.g. __game.getState().openPanel({ type: "note" }).
if (import.meta.env.DEV) Object.assign(window, { __game: useGame, __settings: useSettings });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
