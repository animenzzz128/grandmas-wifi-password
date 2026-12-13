/**
 * Every line a Grandma can say that is fixed in data, so it can be recorded once and reused forever (docs/17, voice bank):
 * her canned lines (data/i18n), the room barks the client adds, and the nudges of every note. Prints JSON:
 *   { "lang": "zh-CN", "lines": ["…", …] }
 * Left out: lines with a {placeholder}, the out-of-character crisis line, and the phone lines (someone else speaks).
 *
 *   npx tsx tools/voice-bank-lines.mts nainai > var/voice-design/nainai-bank-lines.json
 */
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseWorld, worldLang } from "@gwp/engine";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const id = process.argv[2] ?? "nainai";
const world = parseWorld(JSON.parse(readFileSync(join(root, "data/grandmas", `${id}.json`), "utf8")));
const lang = worldLang(world);
const strings = JSON.parse(readFileSync(join(root, "data/i18n", `${lang}.json`), "utf8")) as { ui: Record<string, string>; grandma: Record<string, string[]> };

const SKIP = new Set(["crisis", "misheard", "phone_lead", "phone_none"]);
const lines = new Set<string>();
for (const [key, bank] of Object.entries(strings.grandma)) if (!SKIP.has(key)) bank.forEach((l) => lines.add(l));
for (const [key, text] of Object.entries(strings.ui)) if (key.startsWith("bark.")) lines.add(text);
for (const recipe of world.recipes) for (const n of recipe.nudges ?? []) lines.add(n);

process.stdout.write(JSON.stringify({ lang, lines: [...lines].filter((l) => !l.includes("{")) }, null, 2) + "\n");
