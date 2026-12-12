/** "Seeing it brings it back" (docs/14 phase 2, iteration 73): memories that need an object. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkWorld, factById, forgetful, mockGrandmaReply, parseWorld, recipeById, seenObjects } from "../src/index.ts";
import type { GrandmaWorld } from "../src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const rosie = parseWorld(JSON.parse(readFileSync(join(here, "../../../data/grandmas/rosie.json"), "utf8")));
const hard = recipeById(rosie, "r_hard")!;

describe("memories that need an object", () => {
  it("are veiled (no year) until the object is seen, then whole", () => {
    const before = factById(forgetful(rosie, hard), "f_michael_born")!;
    expect(before.year).toBeUndefined();
    expect(before.text).not.toContain("1966");
    expect(before.text).toMatch(/album/);
    const after = factById(forgetful(rosie, hard, ["photo_album"]), "f_michael_born")!;
    expect(after.year).toBe(1966);
    expect(after.text).toContain("1966");
    expect(factById(rosie, "f_michael_born")!.year).toBe(1966); // the data keeps the truth
  });

  it("the offline Grandma tells it veiled, then whole once she's shown the album", () => {
    const ask = (seen: string[]) => mockGrandmaReply({ world: rosie, recipe: hard, input: { kind: "ask", text: "What year was Uncle Michael born?" }, seed: "s", recentFactIds: [], seen }).reply;
    expect(ask([])).not.toContain("1966");
    expect(ask(["photo_album"])).toContain("1966");
  });

  it("what counts as seen: a close look or an object shown, and the one being shown now", () => {
    const state = { events: ["note", "inspect:sled"], history: [{ role: "player" as const, text: "", objectId: "tv" }] };
    expect(seenObjects(state, "photo_album").sort()).toEqual(["photo_album", "sled", "tv"]);
  });

  it("checkWorld keeps the veil honest", () => {
    const with_ = (patch: object): GrandmaWorld => ({ ...rosie, facts: rosie.facts.map((f) => (f.id === "f_michael_born" ? { ...f, ...patch } : f)) });
    expect(checkWorld(with_({ veiled: "Michael came along in 1966." })).join()).toMatch(/veiled says its year/);
    expect(checkWorld(with_({ veiled: undefined })).join()).toMatch(/revealed_by and veiled go together/);
    expect(checkWorld(rosie)).toEqual([]);
  });
});
