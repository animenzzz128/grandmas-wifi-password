/** "She misremembers, the room corrects her" (docs/14 phase 3, iteration 70): a year she insists on. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { asBelieved, checkWorld, factById, forgetful, parseWorld, recipeById, validateReply, validationContext } from "../src/index.ts";
import type { GrandmaOutput, GrandmaWorld } from "../src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const rosie = parseWorld(JSON.parse(readFileSync(join(here, "../../../data/grandmas/rosie.json"), "utf8")));
const walleye = recipeById(rosie, "hard:sock_thief+walleye_year!")!;
const other = recipeById(rosie, "r_easy")!;
const out = (reply: string, fact_ids_used: string[]): GrandmaOutput => ({ reply, fact_ids_used, distractor_ids: [], mood: "happy" });

describe("a year she insists on", () => {
  it("the data keeps the truth; her mind has her year, on every note", () => {
    expect(factById(rosie, "f_walleye")!.year).toBe(1973);
    for (const r of [walleye, other]) {
      const f = factById(forgetful(rosie, r), "f_walleye")!;
      expect(f.year).toBe(1975);
      expect(f.text).toContain("1975");
      expect(f.text).not.toContain("1973");
    }
    expect(asBelieved(factById(rosie, "f_tv")!)).toBe(factById(rosie, "f_tv"));
  });

  it("telling it with her year isn't a contradiction; the true year is never hers to say on its note", () => {
    const ctx = validationContext(rosie, walleye, 2026);
    expect(validateReply(rosie, out("Your grandpa caught that walleye in 1975, twelve pounds of it.", ["f_walleye"]), ctx)).toEqual([]);
    expect(validateReply(rosie, out("Your grandpa caught that walleye in 1973.", ["f_walleye"]), ctx).join()).toMatch(/can't remember/);
  });

  it("checkWorld wants a dated fact that says its true year", () => {
    const bad = (patch: object): GrandmaWorld => ({ ...rosie, facts: rosie.facts.map((f) => (f.id === "f_walleye" ? { ...f, ...patch } : f)) });
    expect(checkWorld(bad({ insists: 1973 })).join()).toMatch(/insists on its own year/);
    expect(checkWorld(bad({ text: "Grandpa caught a big walleye." })).join()).toMatch(/must say 1973/);
    expect(checkWorld(bad({ misremembers: 1972 })).join()).toMatch(/both misremembers and insists/);
    expect(checkWorld(rosie)).toEqual([]);
  });
});
