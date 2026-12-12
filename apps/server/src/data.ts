/** Loads and validates everything under data/ once at startup. A bad file stops the server with a clear error. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SceneManifest, Strings, checkScene, parseWorld, worldLang } from "@gwp/engine";
import type { GrandmaWorld } from "@gwp/engine";

export interface GameData {
  worlds: Map<string, GrandmaWorld>;
  scenes: Map<string, SceneManifest>;
  /** world id -> scene id */
  sceneForWorld: Map<string, string>;
  /** English strings: the UI's own barks and the default for a world without a language. */
  strings: Strings;
  /** Every data/i18n file, by its lang ("en", "zh-CN"): a Grandma's canned lines come from the one she speaks. */
  stringsByLang: Map<string, Strings>;
}

/** The strings in the language this Grandma speaks (English if there is no file for it). */
export function stringsFor(data: Pick<GameData, "strings" | "stringsByLang">, world?: GrandmaWorld): Strings {
  return (world && data.stringsByLang.get(worldLang(world))) || data.strings;
}

const readJson = (p: string): unknown => JSON.parse(readFileSync(p, "utf8"));
const jsonFiles = (dir: string) => readdirSync(dir).filter((f) => f.endsWith(".json"));

export function loadGameData(dataDir: string, lang = "en"): GameData {
  const worlds = new Map<string, GrandmaWorld>();
  for (const f of jsonFiles(join(dataDir, "grandmas"))) {
    const world = parseWorld(readJson(join(dataDir, "grandmas", f)));
    worlds.set(world.id, world);
  }
  const scenes = new Map<string, SceneManifest>();
  const sceneForWorld = new Map<string, string>();
  for (const f of jsonFiles(join(dataDir, "scenes"))) {
    const scene = SceneManifest.parse(readJson(join(dataDir, "scenes", f)));
    const world = worlds.get(scene.world_id);
    if (!world) throw new Error(`scene ${scene.id}: unknown world ${scene.world_id}`);
    const problems = checkScene(scene, new Set(world.facts.map((x) => x.id)), world.facts);
    if (problems.length) throw new Error(problems.join("\n"));
    scenes.set(scene.id, scene);
    if (!sceneForWorld.has(world.id)) sceneForWorld.set(world.id, scene.id);
  }
  const stringsByLang = new Map<string, Strings>();
  for (const f of jsonFiles(join(dataDir, "i18n"))) {
    const s = Strings.parse(readJson(join(dataDir, "i18n", f)));
    if (`${s.lang}.json` !== f) throw new Error(`data/i18n/${f}: its lang is "${s.lang}"; the file must be named after it`);
    stringsByLang.set(s.lang, s);
  }
  const strings = stringsByLang.get(lang);
  if (!strings) throw new Error(`no data/i18n/${lang}.json`);
  for (const w of worlds.values()) if (!stringsByLang.has(worldLang(w))) throw new Error(`world ${w.id} speaks ${worldLang(w)}, but there is no data/i18n/${worldLang(w)}.json`);
  return { worlds, scenes, sceneForWorld, strings, stringsByLang };
}
