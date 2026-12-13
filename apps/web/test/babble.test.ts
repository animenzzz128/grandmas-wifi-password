import { afterEach, describe, expect, it, vi } from "vitest";
import { syllables } from "../src/audio.ts";

describe("奶奶's babble (docs/17)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it("says one syllable per Chinese character, word or digit, and rests at commas and full stops", () => {
    expect(syllables("哎哟，乖囡！")).toEqual(["哎", "哟", ",", "乖", "囡", "."]);
    expect(syllables("Wi-Fi 密码？")).toEqual(["Wi", "Fi", "密", "码", "."]);
    expect(syllables("1972年")).toEqual(["1", "9", "7", "2", "年"]);
    expect(syllables("……")).toEqual(["."]);
  });

  it("is her recorded voice by default on the Chinese page; old babble saves go back to it once, new choices stay", async () => {
    vi.stubGlobal("window", { speechSynthesis: {} }); // a browser that can speak
    const saved: Record<string, string> = { "gwp-settings": JSON.stringify({ lang: "zh-CN", voice: "blips" }) };
    vi.stubGlobal("localStorage", { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => void (saved[k] = v), removeItem: () => {} });
    expect((await import("../src/settings.ts")).useSettings.getState().voice).toBe("spoken");
    vi.resetModules();
    saved["gwp-settings"] = JSON.stringify({ lang: "zh-CN", voice: "blips", voiceRules: 1 });
    expect((await import("../src/settings.ts")).useSettings.getState().voice).toBe("blips");
  });
});
