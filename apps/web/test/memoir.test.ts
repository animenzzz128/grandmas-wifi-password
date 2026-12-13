import { describe, expect, it } from "vitest";
import { fullestMemoir, memoirOf, remember } from "../src/memoir.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("her memoir across visits (docs/14 P9)", () => {
  it("counts each memory once, keeps its first line, newest line first", () => {
    const s = memory();
    expect(memoirOf("Rosie", s)).toEqual({ heard: 0, total: 0, lines: [] });
    expect(remember("Rosie", 47, ["ma", "mb"], "Biscuit stole every sock.", s)).toBe(2);
    expect(remember("Rosie", 47, ["mb", "mc"], "Walt proposed in 1960.", s)).toBe(1);
    expect(remember("Rosie", 47, ["ma"], "Biscuit again.", s)).toBe(0);
    expect(memoirOf("Rosie", s)).toEqual({ heard: 3, total: 47, lines: ["Walt proposed in 1960.", "Biscuit stole every sock."] });
  });

  it("the title shows the fullest one; junk in storage reads as empty", () => {
    const s = memory();
    expect(fullestMemoir(s)).toBeUndefined();
    remember("Rosie", 47, ["ma"], "x", s);
    remember("王秀兰", 12, ["m1", "m2"], "y", s);
    expect(fullestMemoir(s)).toEqual({ name: "王秀兰", heard: 2, total: 12 });
    // A Chinese page shows only a Chinese-speaking Grandma's memoir, an English page only an English one's.
    remember("Rosie", 40, ["k1"], "Biscuit stole socks.", s);
    expect(fullestMemoir(s, "zh-CN")?.name).toBe("王秀兰");
    expect(fullestMemoir(s, "en")?.name).toBe("Rosie");
    s.setItem("gwp-memoir", "not json");
    expect(memoirOf("Rosie", s).heard).toBe(0);
  });
});
