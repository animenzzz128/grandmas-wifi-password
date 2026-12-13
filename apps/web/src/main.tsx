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
// Whose poster shows while the room loads (house.css .poster).
document.documentElement.dataset.grandma = grandmaFor(uiLang);
{
  // Her poster first: it's what the player sees while the 3D room downloads (house.css .poster).
  const link = document.createElement("link");
  link.rel = "preload";
  link.as = "image";
  link.href = `/poster/${grandmaFor(uiLang)}-${window.matchMedia("(min-aspect-ratio: 1/1)").matches ? "wide" : "tall"}.jpg`;
  document.head.appendChild(link);
}

// Start downloading this language's Grandma and her room at once: 奶奶's page never needs Rosie's (docs/17).
for (const href of grandmaFor(uiLang) === "nainai" ? ["/models/house/room_nainai.glb", "/models/house/grandma_nainai.glb"] : ["/models/house/room.glb", "/models/house/grandma.glb"]) {
  const link = document.createElement("link");
  link.rel = "preload";
  link.href = href;
  link.as = "fetch";
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

// The on-screen keyboard (12-13, phones): iOS and most in-app browsers lay it over the page instead of resizing it.
// --kb is how much of the bottom it covers; the HUD stands on it, so the chat box stays above the keyboard.
const vv = window.visualViewport;
if (vv) {
  const fit = () => document.documentElement.style.setProperty("--kb", `${Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop))}px`);
  vv.addEventListener("resize", fit);
  vv.addEventListener("scroll", fit);
  fit();
}

// Dev only: poke the game state from the browser console, e.g. __game.getState().openPanel({ type: "note" }).
if (import.meta.env.DEV) Object.assign(window, { __game: useGame, __settings: useSettings });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
