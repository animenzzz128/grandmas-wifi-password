import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { memoirFacts, memoryKey, memoryKeys, parseWorld } from "../src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const rosie = parseWorld(JSON.parse(readFileSync(join(here, "../../../data/grandmas/rosie.json"), "utf8")));

describe("memoir keys (docs/14 P9)", () => {
  it("counts real memories, not pointers or the Wi-Fi meta memory", () => {
    const ids = memoirFacts(rosie).map((f) => f.id);
    expect(ids).toContain("f_dog1");
    expect(ids).not.toContain("f_router");
    expect(ids.some((id) => id.endsWith("_ptr"))).toBe(false);
  });

  it("keys are stable, opaque and deduplicated, and skip memories that don't count", () => {
    const k = memoryKey(rosie, "f_house_number");
    expect(k).toBe(memoryKey(rosie, "f_house_number"));
    expect(k).not.toMatch(/house|number|412/);
    expect(memoryKeys(rosie, ["f_dog1", "f_dog1", "f_router", "f_sockthief_ptr"])).toEqual([memoryKey(rosie, "f_dog1")]);
  });
});
