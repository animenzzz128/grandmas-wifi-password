/** Player-facing text comes from data/i18n (technical design §8.3 rule 4). Never hard-code UI copy in components. */
import en from "../../../data/i18n/en.json";
import zh from "../../../data/i18n/zh-CN.json";
import { fill } from "@gwp/engine";
import { keyLabel, useSettings } from "./settings.ts";
import type { UiLang } from "./settings.ts";

/** The player's current keys, for strings like "{use} · Talk to Grandma" (keys can be remapped in Settings). */
function keyVars(): Record<string, string> {
  const k = useSettings.getState().keys;
  const move = [k.forward, k.left, k.back, k.right].map(keyLabel);
  return {
    move: move.every((m) => m.length === 1) ? move.join("") : move.join("/"),
    use: keyLabel(k.use),
    putBack: keyLabel(k.putBack),
    notebook: keyLabel(k.notebook),
    speak: keyLabel(k.speak),
  };
}

const TABLES: Record<UiLang, Record<string, string>> = { en: en.ui, "zh-CN": zh.ui };

/** The UI language, fixed for this page load: switching it reloads the page (switchLang), so no text is half-changed. */
export const uiLang: UiLang = useSettings.getState().lang;
const ui: Record<string, string> = { ...en.ui, ...TABLES[uiLang] };
if (typeof document !== "undefined") {
  document.documentElement.lang = uiLang;
  if (uiLang !== "en" && ui.title) document.title = ui.title; // "奶奶的Wi-Fi密码" in the tab
}

/** Change the UI language: save it, drop any ?lang= from the address (it would win again), reload. */
export function switchLang(lang: UiLang) {
  useSettings.getState().set({ lang });
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  history.replaceState(null, "", url);
  location.reload();
}

/**
 * The Grandma a visit goes to: each language has its own (奶奶 only understands Chinese, Rosie English), so the
 * Chinese strings are written for 奶奶's house and the English ones for Rosie's (docs/17).
 */
export const grandmaFor = (lang: UiLang) => (lang === "zh-CN" ? "nainai" : "rosie");

/** Whether a UI string exists (for optional lines, such as Grandma's reaction to an object). */
export function hasString(key: string): boolean {
  return ui[key] !== undefined;
}

/** Looks up a UI string. With n === 1, a `<key>.one` variant wins if there is one ("1 question"). */
export function t(key: string, vars: Record<string, string | number> = {}): string {
  const template = (vars.n === 1 ? ui[`${key}.one`] : undefined) ?? ui[key];
  if (template === undefined) {
    if (import.meta.env.DEV) console.warn(`missing string: ${key}`);
    return key;
  }
  return fill(template, /{(move|use|putBack|notebook|speak)}/.test(template) ? { ...keyVars(), ...vars } : vars);
}
