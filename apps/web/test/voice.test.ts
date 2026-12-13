import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeUtterance {
  voice: unknown = null;
  rate = 1;
  pitch = 1;
  onstart: (() => void) | null = null;
  onend: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public text: string) {}
}

function fakeSynth() {
  return {
    spoken: [] as FakeUtterance[],
    cancelled: 0,
    speak(u: FakeUtterance) {
      this.spoken.push(u);
    },
    cancel() {
      this.cancelled++;
    },
    getVoices: () => [
      { name: "Microsoft David - English (United States)", lang: "en-US" },
      { name: "Microsoft Zira - English (United States)", lang: "en-US" },
    ],
  };
}

/** speak() first looks for her voice bank (a fetch), so the browser voice starts a moment later. */
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("Grandma's spoken voice", () => {
  let synth: ReturnType<typeof fakeSynth>;
  beforeEach(() => {
    vi.resetModules();
    synth = fakeSynth();
    vi.stubGlobal("window", { speechSynthesis: synth });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    // Rosie has no voice bank: her lines go to the browser voice.
    vi.stubGlobal("fetch", async () => new Response("not found", { status: 404 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a line aloud with a warm voice, slower when nostalgic, and never talks over herself", async () => {
    const { speak } = await import("../src/voice.ts");
    speak(["Oh, the summer of 1968..."], "nostalgic");
    await tick();
    speak(["Now, what was I saying?"], "happy");
    await tick();
    expect(synth.cancelled).toBe(2);
    expect(synth.spoken).toHaveLength(2);
    const [nostalgic, happy] = synth.spoken;
    expect((nostalgic!.voice as { name: string }).name).toMatch(/Zira/);
    expect(nostalgic!.rate).toBeLessThan(happy!.rate);
  });

  it("奶奶 speaks with a Mandarin voice, or not at all: never an English voice reading Chinese", async () => {
    const { pickVoice, serverSpeaks } = await import("../src/voice.ts");
    const v = (name: string, lang: string) => ({ name, lang }) as SpeechSynthesisVoice;
    const english = [v("Microsoft David - English (United States)", "en-US"), v("Microsoft Zira - English (United States)", "en-US")];
    const edge = [...english, v("Microsoft Yunxi Online (Natural) - Chinese (Mainland)", "zh-CN"), v("Microsoft Xiaoxiao Online (Natural) - Chinese (Mainland)", "zh-CN"), v("Microsoft HiuGaai Online (Natural) - Chinese (Cantonese)", "zh-HK")];
    expect(pickVoice(edge, "zh-CN")?.name).toMatch(/Xiaoxiao/);
    expect(pickVoice([...english, v("Google 普通话（中国大陆）", "zh-CN")], "zh-CN")?.name).toMatch(/普通话/);
    expect(pickVoice(english, "zh-CN")).toBeNull();
    expect(pickVoice([], "zh-CN")).toBeUndefined(); // voices not loaded yet: the browser picks by language
    expect(pickVoice(edge, "en")?.name).toMatch(/Zira/);
    // The server's voice only for a Grandma whose language it speaks.
    expect(serverSpeaks({ voice: "elevenlabs", voiceLangs: ["en"] }, "zh-CN")).toBe(false);
    expect(serverSpeaks({ voice: "elevenlabs", voiceLangs: ["en", "zh-CN"] }, "zh-CN")).toBe(true);
    expect(serverSpeaks({ voice: "elevenlabs" }, "en")).toBe(true);
    expect(serverSpeaks({ voice: "browser" }, "en")).toBe(false);
  });

  it("drives the talking flag from the speech events", async () => {
    const { speak, stopSpeaking } = await import("../src/voice.ts");
    const { useGame } = await import("../src/store.ts");
    speak(["Hello, dear."], "happy");
    await tick();
    synth.spoken[0]!.onstart!();
    expect(useGame.getState().grandmaSpeaking).toBe(true);
    synth.spoken[0]!.onend!();
    expect(useGame.getState().grandmaSpeaking).toBe(false);
    speak(["Again."], "happy");
    await tick();
    synth.spoken[1]!.onstart!();
    stopSpeaking();
    expect(useGame.getState().grandmaSpeaking).toBe(false);
  });

  it("a line superseded before it starts is never spoken", async () => {
    const { speak } = await import("../src/voice.ts");
    speak(["First."], "happy");
    speak(["Second."], "happy");
    await tick();
    expect(synth.spoken.map((u) => u.text)).toEqual(["Second."]);
  });

  it("can't listen without a speech recognizer and says so", async () => {
    const { canListen, listen } = await import("../src/voice.ts");
    expect(canListen()).toBe(false);
    const onError = vi.fn();
    listen({ onInterim: () => {}, onFinal: () => {}, onError });
    expect(onError).toHaveBeenCalledWith("unsupported");
  });
});
