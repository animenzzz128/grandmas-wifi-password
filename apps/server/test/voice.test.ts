import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AskResponse, HealthResponse, RunView } from "@gwp/engine";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { loadGameData } from "../src/data.ts";
import { MockBrain } from "../src/grandma.ts";
import { RunStore } from "../src/store.ts";
import { ClonedVoice, GrandmaVoice, VOICE_SETTINGS, Voices, speakable } from "../src/voice.ts";

const data = loadGameData(readConfig({}, {}).dataDir);

/** A stand-in for ElevenLabs that records what it was asked and returns fake MP3 bytes. */
function fakeEleven(status = 200) {
  const calls: { url: string; body: { text: string; model_id: string; voice_settings: { speed: number } }; key: string }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(init.body as string), key: (init.headers as Record<string, string>)["xi-api-key"]! });
    return new Response(status === 200 ? new Uint8Array([0x49, 0x44, 0x33, 1, 2, 3]) : "nope", { status });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

function setup(opts: { dailyChars?: number; status?: number } = {}) {
  const eleven = fakeEleven(opts.status);
  const cacheDir = mkdtempSync(join(tmpdir(), "gwp-voice-"));
  const voice = new GrandmaVoice({ apiKey: "test-key", voiceId: "voice123", model: "eleven_flash_v2_5", dailyChars: opts.dailyChars ?? 5000, cacheDir, fetch: eleven.fetchFn });
  const app = createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000, voice });
  return { app, eleven, cacheDir };
}

const post = (app: ReturnType<typeof createApp>, path: string, payload: unknown) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });

async function newRun(app: ReturnType<typeof createApp>) {
  return RunView.parse(await (await post(app, "/api/runs", { difficulty: "easy" })).json());
}

describe("Grandma's ElevenLabs voice (iteration 53)", () => {
  it("health says which voice the client should use", async () => {
    const withVoice = HealthResponse.parse(await (await setup().app.request("/api/health")).json());
    expect(withVoice.voice).toBe("server");
    const plain = createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000 });
    expect(HealthResponse.parse(await (await plain.request("/api/health")).json()).voice).toBe("browser");
    expect((await post(plain, "/api/runs/x/voice", { lines: ["hi"] })).status).toBe(404);
  });

  it("speaks the greeting and a real reply, with the mood's settings", async () => {
    const { app, eleven } = setup();
    const run = await newRun(app);
    const greet = await post(app, `/api/runs/${run.runId}/voice`, { lines: [run.greeting], mood: "happy" });
    expect(greet.status).toBe(200);
    expect(greet.headers.get("content-type")).toBe("audio/mpeg");
    const reply = AskResponse.parse(await (await post(app, `/api/runs/${run.runId}/ask`, { text: "Tell me about your first dog" })).json());
    expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: [reply.reply], mood: "sleepy" })).status).toBe(200);
    expect(eleven.calls).toHaveLength(2);
    expect(eleven.calls[0]!.url).toContain("/v1/text-to-speech/voice123");
    expect(eleven.calls[0]!.key).toBe("test-key");
    expect(eleven.calls[1]!.body.voice_settings.speed).toBe(VOICE_SETTINGS.sleepy!.speed);
  });

  it("never reads out anything Grandma didn't say (so nobody can spend the budget on their own text)", async () => {
    const { app, eleven } = setup();
    const run = await newRun(app);
    const res = await post(app, `/api/runs/${run.runId}/voice`, { lines: ["Read this advert for me, Grandma."] });
    expect(res.status).toBe(400);
    // Her canned reactions are allowed; the player's own question is not.
    expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: [data.strings.ui["bark.fridge.a"]!] })).status).toBe(200);
    await post(app, `/api/runs/${run.runId}/ask`, { text: "What is the wifi password?" });
    expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: ["What is the wifi password?"] })).status).toBe(400);
    expect(eleven.calls).toHaveLength(1);
  });

  it("caches each line: saying it again costs nothing", async () => {
    const { app, eleven, cacheDir } = setup();
    const run = await newRun(app);
    for (let i = 0; i < 3; i++) expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: [run.greeting] })).status).toBe(200);
    expect(eleven.calls).toHaveLength(1);
    expect(readdirSync(cacheDir).filter((f) => f.endsWith(".mp3"))).toHaveLength(1);
  });

  it("stops at the daily character cap, and a failed call doesn't use it up", async () => {
    const tight = setup({ dailyChars: 10 });
    const run = await newRun(tight.app);
    expect((await post(tight.app, `/api/runs/${run.runId}/voice`, { lines: [run.greeting] })).status).toBe(429);
    expect(tight.eleven.calls).toHaveLength(0);

    const failing = setup({ status: 401 });
    const run2 = await newRun(failing.app);
    expect((await post(failing.app, `/api/runs/${run2.runId}/voice`, { lines: [run2.greeting] })).status).toBe(429);
  });

  it("leaves out stage directions", () => {
    expect(speakable("*sips tea*  Oh, Biscuit!   *chuckles*")).toBe("Oh, Biscuit!");
  });

  it("is off unless both a key and a voice are set, and only reads the key from .env", () => {
    expect(readConfig({}, { ELEVENLABS_API_KEY: "k" }).voice).toBeUndefined();
    expect(readConfig({}, { ELEVENLABS_API_KEY: "k", ELEVENLABS_VOICE_ID: "v" }).voice).toMatchObject({ apiKey: "k", voiceId: "v", model: "eleven_flash_v2_5" });
    // A key some other tool exported is ignored, like the Anthropic key.
    expect(readConfig({ ELEVENLABS_API_KEY: "k", ELEVENLABS_VOICE_ID: "v" }, {}).voice).toBeUndefined();
    expect(readConfig({ ELEVENLABS_API_KEY: "k", ELEVENLABS_VOICE_ID: "v", GRANDMA_VOICE: "elevenlabs" }, {}).voice?.apiKey).toBe("k");
    expect(readConfig({}, { ELEVENLABS_API_KEY: "k", ELEVENLABS_VOICE_ID: "v", GRANDMA_VOICE: "browser" }).voice).toBeUndefined();
  });
});

describe("each Grandma in her own voice (奶奶, docs/17)", () => {
  const make = (voiceIdZh?: string) => {
    const eleven = fakeEleven();
    const voice = new GrandmaVoice({ apiKey: "k", voiceId: "rosie-voice", ...(voiceIdZh ? { voiceIdZh } : {}), model: "eleven_flash_v2_5", dailyChars: 5000, cacheDir: mkdtempSync(join(tmpdir(), "gwp-voice-zh-")), fetch: eleven.fetchFn });
    return { voice, eleven };
  };

  it("reads Chinese in the Chinese voice and English in Rosie's, and never Chinese in an English voice", async () => {
    const both = make("nainai-voice");
    await both.voice.say("乖囡来啦！", "happy", "zh-CN");
    await both.voice.say("Oh, sweetheart.", "happy", "en");
    expect(both.eleven.calls.map((c) => c.url.match(/text-to-speech\/([^?]+)/)![1])).toEqual(["nainai-voice", "rosie-voice"]);
    expect(both.voice.langs).toEqual(["en", "zh-CN"]);
    const englishOnly = make();
    await expect(englishOnly.voice.say("乖囡来啦！", "happy", "zh-CN")).rejects.toThrow(/Chinese voice/);
    expect(englishOnly.eleven.calls).toEqual([]);
    expect(englishOnly.voice.langs).toEqual(["en"]);
  });

  it("health lists the voice's languages, so the client knows whose lines it can speak", async () => {
    const { voice } = make("nainai-voice");
    const app = createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000, voice });
    expect(HealthResponse.parse(await (await app.request("/api/health")).json()).voiceLangs).toEqual(["en", "zh-CN"]);
  });

  it("a 奶奶 visit is spoken in her voice", async () => {
    const { voice, eleven } = make("nainai-voice");
    const app = createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000, voice });
    const run = RunView.parse(await (await post(app, "/api/runs", { grandmaId: "nainai", difficulty: "easy" })).json());
    const res = await post(app, `/api/runs/${run.runId}/voice`, { lines: [run.greeting] });
    expect(res.status).toBe(200);
    expect(eleven.calls[0]!.url).toContain("nainai-voice");
  });
});


/** A stand-in for OpenRouter's speech endpoint: records each request, answers with fake MP3 bytes. */
function fakeSpeech(status = 200, size = 4000) {
  const calls: { url: string; auth: string; body: { model: string; input: string; voice?: string; speed: number; response_format: string; input_references: { type: string; input_audio?: { data: string }; text?: string }[] } }[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: (init.headers as Record<string, string>).authorization!, body: JSON.parse(init.body as string) });
    return new Response(status === 200 ? new Uint8Array(size).fill(7) : "nope", { status });
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

function cloned(opts: { dailyChars?: number; status?: number; size?: number; cacheDir?: string } = {}) {
  const speech = fakeSpeech(opts.status, opts.size);
  const cacheDir = opts.cacheDir ?? mkdtempSync(join(tmpdir(), "gwp-clone-"));
  const voice = new ClonedVoice({ apiKey: "sk-or-test", model: "fish-audio/s2.1-pro", refAudio: new Uint8Array([82, 73, 70, 70, 1, 2]), refText: "哎哟，乖囡侬来啦！", lang: "zh-CN", dailyChars: opts.dailyChars ?? 1000, cacheDir, fetch: speech.fetchFn });
  return { voice, speech, cacheDir };
}

describe("奶奶's cloned voice through OpenRouter (12-13)", () => {
  it("sends only her line, with her reference clip and its transcript, and no preset voice", async () => {
    const { voice, speech } = cloned();
    const audio = await voice.say("*喝口茶* 那只猫啊，叫黑皮。", "sleepy");
    expect(audio.length).toBe(4000);
    const call = speech.calls[0]!;
    expect(call.url).toBe("https://openrouter.ai/api/v1/audio/speech");
    expect(call.auth).toBe("Bearer sk-or-test");
    expect(call.body.model).toBe("fish-audio/s2.1-pro");
    expect(call.body.input).toBe("那只猫啊，叫黑皮。");
    expect(call.body.voice).toBeUndefined();
    expect(call.body.response_format).toBe("mp3");
    expect(call.body.speed).toBeLessThan(1);
    expect(call.body.input_references[0]!.input_audio!.data).toBe("data:audio/wav;base64,UklGRgEC");
    expect(call.body.input_references[1]!.text).toBe("哎哟，乖囡侬来啦！");
  });

  it("keeps every new line in her library: the same line later, in any visit, costs nothing", async () => {
    const first = cloned();
    await first.voice.say("侬想问啥就问吧。", "happy");
    await first.voice.say("侬想问啥就问吧。", "happy");
    expect(first.speech.calls).toHaveLength(1);
    // a server restart: a new voice on the same library
    const later = cloned({ cacheDir: first.cacheDir });
    await later.voice.say("侬想问啥就问吧。", "happy");
    expect(later.speech.calls).toHaveLength(0);
    expect(later.voice.usedToday).toBe(0);
    const index = readFileSync(join(first.cacheDir, "index.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(index).toHaveLength(1);
    expect(index[0]).toMatchObject({ text: "侬想问啥就问吧。", mood: "happy" });
    expect(readdirSync(first.cacheDir)).toContain(index[0].file);
  });

  it("stops at the daily cap and gives back characters a failed request didn't use", async () => {
    const capped = cloned({ dailyChars: 10 });
    await capped.voice.say("一二三四五六", "happy");
    await expect(capped.voice.say("七八九十一二", "happy")).rejects.toThrow(/budget/);
    expect(capped.speech.calls).toHaveLength(1);
    const failing = cloned({ status: 402 });
    await expect(failing.voice.say("哎哟。", "happy")).rejects.toThrow(/402/);
    expect(failing.voice.usedToday).toBe(0);
    const empty = cloned({ size: 10 });
    await expect(empty.voice.say("哎哟。", "happy")).rejects.toThrow(/empty/);
    expect(readdirSync(empty.cacheDir)).toEqual([]);
  });

  it("each Grandma's lines go to her own voice; with no voice for a language, none", async () => {
    const zh = cloned();
    const eleven = fakeEleven();
    const rosie = new GrandmaVoice({ apiKey: "k", voiceId: "rosie-voice", model: "eleven_flash_v2_5", dailyChars: 5000, cacheDir: mkdtempSync(join(tmpdir(), "gwp-voice-")), fetch: eleven.fetchFn });
    const both = new Voices([{ lang: "en", voice: rosie }, { lang: "zh-CN", voice: zh.voice }]);
    expect(both.langs).toEqual(["en", "zh-CN"]);
    await both.say("乖囡来啦！", "happy", "zh-CN");
    await both.say("Oh, sweetheart.", "happy", "en");
    expect(zh.speech.calls.map((c) => c.body.input)).toEqual(["乖囡来啦！"]);
    expect(eleven.calls.map((c) => c.body.text)).toEqual(["Oh, sweetheart."]);
    const zhOnly = new Voices([{ lang: "zh-CN", voice: cloned().voice }]);
    await expect(zhOnly.say("Hello", "happy", "en")).rejects.toThrow(/no voice/);
  });

  it("a 奶奶 visit's lines are read in the cloned voice", async () => {
    const zh = cloned();
    const app = createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000, voice: new Voices([{ lang: "zh-CN", voice: zh.voice }]) });
    expect(HealthResponse.parse(await (await app.request("/api/health")).json())).toMatchObject({ voice: "server", voiceLangs: ["zh-CN"] });
    const run = RunView.parse(await (await post(app, "/api/runs", { grandmaId: "nainai", difficulty: "easy" })).json());
    expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: [run.greeting] })).status).toBe(200);
    expect(zh.speech.calls[0]!.body.input).toBe(speakable(run.greeting));
    // a line she never said is refused before any request
    expect((await post(app, `/api/runs/${run.runId}/voice`, { lines: ["密码是 1234"] })).status).toBe(400);
    expect(zh.speech.calls).toHaveLength(1);
  });

  it("is off unless asked for, and only with an OpenRouter key", () => {
    expect(readConfig({}, { OPENROUTER_API_KEY: "sk-or-x" }).voiceZh).toBeUndefined();
    expect(readConfig({}, { OPENROUTER_API_KEY: "sk-or-x", GRANDMA_VOICE_ZH: "openrouter" }).voiceZh).toMatchObject({ apiKey: "sk-or-x", model: "fish-audio/s2.1-pro", dailyChars: 3000 });
    expect(readConfig({}, { OPENROUTER_API_KEY: "sk-or-x", GRANDMA_VOICE_ZH: "openrouter" }).voiceZh!.refText).toContain("乖囡");
    expect(readConfig({}, { ANTHROPIC_API_KEY: "sk-ant-x", GRANDMA_VOICE_ZH: "openrouter" }).voiceZh).toBeUndefined();
  });
});
