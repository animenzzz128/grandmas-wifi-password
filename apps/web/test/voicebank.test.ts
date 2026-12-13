import { beforeEach, describe, expect, it } from "vitest";
import { allBanked, bankPlan, clipBytes, loadBank, resetBanks, type VoiceBank } from "../src/voicebank.ts";

const bank: VoiceBank = {
  lines: { "哎哟，乖囡你来啦！": "greet.mp3", "嗯……奶奶闭会儿眼睛，就一会儿……": "nap.mp3" },
  moods: { happy: ["h1.mp3", "h2.mp3"], nostalgic: ["n1.mp3"], sleepy: [] },
};

describe("奶奶's voice bank", () => {
  beforeEach(resetBanks);

  it("plays recorded lines as they are, and one mood sound for lines the model worded fresh", () => {
    expect(bankPlan(bank, "nainai", ["哎哟，乖囡你来啦！"], "happy", 0)).toEqual(["/voice/nainai/greet.mp3"]);
    // A fresh reply, then the nap line: a sound for the reply, then her recorded nap line.
    expect(bankPlan(bank, "nainai", ["那只猫叫煤球。", "嗯……奶奶闭会儿眼睛，就一会儿……"], "nostalgic", 3)).toEqual(["/voice/nainai/n1.mp3", "/voice/nainai/nap.mp3"]);
    // Two fresh lines in a row make one sound, not two sighs.
    expect(bankPlan(bank, "nainai", ["一句。", "又一句。"], "happy", 1)).toEqual(["/voice/nainai/h2.mp3"]);
    // A mood with no sounds borrows a happy one.
    expect(bankPlan(bank, "nainai", ["困了"], "sleepy", 0)).toEqual(["/voice/nainai/h1.mp3"]);
    expect(allBanked(bank, ["哎哟，乖囡你来啦！"])).toBe(true);
    expect(allBanked(bank, ["哎哟，乖囡你来啦！", "新的话"])).toBe(false);
  });

  it("loads a Grandma's bank once, and treats a missing one (or the index page instead) as none", async () => {
    let calls = 0;
    const json = (async () => {
      calls++;
      return new Response(JSON.stringify(bank), { headers: { "content-type": "application/json" } });
    }) as unknown as typeof fetch;
    expect(await loadBank("nainai", json)).toEqual(bank);
    expect(await loadBank("nainai", json)).toEqual(bank);
    expect(calls).toBe(1);
    const html = (async () => new Response("<!doctype html>", { headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
    expect(await loadBank("rosie", html)).toBeNull();
    const down = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await loadBank("other", down)).toBeNull();
  });

  it("fetches a clip once and hands out a fresh copy each time (decoding detaches the buffer)", async () => {
    let calls = 0;
    const f = (async () => {
      calls++;
      return new Response(new Uint8Array([1, 2, 3]));
    }) as unknown as typeof fetch;
    const a = await clipBytes("/voice/nainai/x.mp3", f);
    const b = await clipBytes("/voice/nainai/x.mp3", f);
    expect(calls).toBe(1);
    expect(a).not.toBe(b);
    expect(new Uint8Array(b!)).toEqual(new Uint8Array([1, 2, 3]));
  });
});
