/**
 * Grandma's spoken voice, from ElevenLabs text-to-speech (iteration 53). The browser's own speech voices
 * sounded like an assistant; ElevenLabs can speak in a designed elderly voice (tools/design-grandma-voice.mjs).
 *
 * Guards, because every character costs money:
 * - It only speaks what Grandma actually said in that visit (or one of her canned reactions); app.ts checks.
 * - Each line is synthesised once and cached on disk (var/voice), so a repeated line is free.
 * - A daily character cap (UTC day). Past it, or without a key, the client falls back to the browser voice.
 * Only Grandma's own lines go to ElevenLabs, never anything the player typed.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

export interface VoiceOptions {
  apiKey: string;
  /** Rosie's voice (English). */
  voiceId: string;
  /** A Chinese Grandma's voice (奶奶, docs/17). Without it she isn't spoken here, and the browser's Mandarin voice reads her lines. */
  voiceIdZh?: string;
  /** ElevenLabs model, e.g. eleven_flash_v2_5 (fast and half price) or eleven_multilingual_v2. */
  model: string;
  /** Characters a UTC day may synthesise (cached lines don't count). */
  dailyChars: number;
  cacheDir: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** How she says it, by mood: slower and steadier when sleepy or wistful, livelier when teasing. */
export const VOICE_SETTINGS: Record<string, { stability: number; style: number; speed: number }> = {
  happy: { stability: 0.45, style: 0.3, speed: 0.92 },
  teasing: { stability: 0.35, style: 0.45, speed: 0.95 },
  nostalgic: { stability: 0.55, style: 0.25, speed: 0.86 },
  confused: { stability: 0.4, style: 0.3, speed: 0.88 },
  suspicious: { stability: 0.5, style: 0.35, speed: 0.88 },
  worried: { stability: 0.45, style: 0.3, speed: 0.9 },
  sleepy: { stability: 0.7, style: 0.1, speed: 0.8 },
};

export class VoiceUnavailable extends Error {}

/** Text as it should be read: stage directions like *sips tea* dropped, spaces tidied. */
export function speakable(text: string): string {
  return text
    .replace(/\*[^*]{0,80}\*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export class GrandmaVoice {
  readonly provider = "elevenlabs";
  private day = "";
  private used = 0;

  constructor(private opts: VoiceOptions) {
    mkdirSync(opts.cacheDir, { recursive: true });
  }

  /** Characters synthesised today (UTC). */
  get usedToday(): number {
    this.rollDay();
    return this.used;
  }

  private rollDay() {
    const day = (this.opts.now?.() ?? new Date()).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.used = 0;
    }
  }

  /** The languages there's a voice for. */
  get langs(): string[] {
    return ["en", ...(this.opts.voiceIdZh ? ["zh-CN"] : [])];
  }

  /** Each Grandma speaks in her own voice: an English voice reading Chinese sounds like neither. */
  private voiceFor(lang: string): string {
    if (!lang.startsWith("zh")) return this.opts.voiceId;
    if (!this.opts.voiceIdZh) throw new VoiceUnavailable("no Chinese voice set up");
    return this.opts.voiceIdZh;
  }

  private cacheKey(voiceId: string, text: string, mood: string): string {
    return createHash("sha256").update(`${voiceId}|${this.opts.model}|${mood}|${text}`).digest("hex").slice(0, 32);
  }

  /** MP3 audio of Grandma saying `text` in `mood`, in her language's voice. Throws VoiceUnavailable when the day's cap is reached. */
  async say(rawText: string, mood: string, lang = "en"): Promise<Uint8Array> {
    const text = speakable(rawText);
    if (!text) throw new VoiceUnavailable("nothing to say");
    const voiceId = this.voiceFor(lang);
    const settings = VOICE_SETTINGS[mood] ?? VOICE_SETTINGS.happy!;
    const file = join(this.opts.cacheDir, `${this.cacheKey(voiceId, text, mood in VOICE_SETTINGS ? mood : "happy")}.mp3`);
    if (existsSync(file)) return readFileSync(file);

    this.rollDay();
    if (this.used + text.length > this.opts.dailyChars) throw new VoiceUnavailable("daily voice budget used");
    this.used += text.length;

    const url = `${this.opts.baseUrl ?? "https://api.elevenlabs.io"}/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_64`;
    const res = await (this.opts.fetch ?? fetch)(url, {
      method: "POST",
      headers: { "xi-api-key": this.opts.apiKey, "content-type": "application/json", accept: "audio/mpeg" },
      body: JSON.stringify({
        text,
        model_id: this.opts.model,
        voice_settings: { stability: settings.stability, similarity_boost: 0.8, style: settings.style, speed: settings.speed, use_speaker_boost: true },
      }),
    });
    if (!res.ok) {
      this.used -= text.length; // nothing was spoken
      const detail = await res.text().catch(() => "");
      console.error(`[voice] ElevenLabs ${res.status}: ${detail.slice(0, 200)}`);
      throw new VoiceUnavailable(`ElevenLabs ${res.status}`);
    }
    const audio = new Uint8Array(await res.arrayBuffer());
    writeFileSync(file, audio);
    return audio;
  }
}

/** What GrandmaVoice and ClonedVoice share: one Grandma's voice in one or more languages. */
export interface Speaker {
  langs: string[];
  say(text: string, mood: string, lang?: string): Promise<Uint8Array>;
}

export interface ClonedVoiceOptions {
  /** The OpenRouter key (the same one Grandma's brain uses). */
  apiKey: string;
  /** A speech model that clones from a reference clip, e.g. fish-audio/s2.1-pro (about 2 s a line; Qwen's cloning took 20-30 s and cut lines short, 12-13). */
  model: string;
  /** Her reference recording (WAV) and its transcript: apps/server/voices/<grandma>.wav and .json. */
  refAudio: Uint8Array;
  refText: string;
  /** The language this voice speaks ("zh-CN"). */
  lang: string;
  /** Characters a UTC day may synthesise; lines already in her library don't count. */
  dailyChars: number;
  /** Her library: every line spoken once is kept here, so it never costs again. */
  cacheDir: string;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** Slower when sleepy or wistful. Her reference clip is already an old lady's pace. */
const CLONE_SPEED: Record<string, number> = { sleepy: 0.85, nostalgic: 0.92, worried: 0.95 };

/**
 * A Grandma's own voice for lines nobody recorded ahead (12-13): OpenRouter's speech endpoint, cloning her from the
 * reference clip her voice bank was recorded from, so a model-written reply sounds like her fixed lines.
 * - Each new line is synthesised once and kept in her library (cacheDir, with index.jsonl of what each file says);
 *   the same line later, in any visit, is read from disk for free.
 * - A daily character cap, like GrandmaVoice. Past it the client shows her words with one of her mood sounds.
 * - Only her own lines are sent (app.ts checks), with her reference clip; never anything the player typed.
 */
export class ClonedVoice implements Speaker {
  readonly provider = "openrouter";
  private day = "";
  private used = 0;
  private ref: string;
  private refId: string;

  constructor(private opts: ClonedVoiceOptions) {
    mkdirSync(opts.cacheDir, { recursive: true });
    this.ref = `data:audio/wav;base64,${Buffer.from(opts.refAudio).toString("base64")}`;
    this.refId = createHash("sha256").update(opts.refAudio).digest("hex").slice(0, 12);
  }

  get langs(): string[] {
    return [this.opts.lang];
  }

  get usedToday(): number {
    this.rollDay();
    return this.used;
  }

  private rollDay() {
    const day = (this.opts.now?.() ?? new Date()).toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.used = 0;
    }
  }

  /** The library file for a line: same voice, model, pace and words → same file. */
  fileFor(text: string, mood: string): string {
    const speed = CLONE_SPEED[mood] ?? 1;
    const key = createHash("sha256").update(`${this.refId}|${this.opts.model}|${speed}|${text}`).digest("hex").slice(0, 32);
    return join(this.opts.cacheDir, `${key}.mp3`);
  }

  async say(rawText: string, mood: string): Promise<Uint8Array> {
    const text = speakable(rawText);
    if (!text) throw new VoiceUnavailable("nothing to say");
    const file = this.fileFor(text, mood);
    if (existsSync(file)) return readFileSync(file);

    this.rollDay();
    if (this.used + text.length > this.opts.dailyChars) throw new VoiceUnavailable("daily voice budget used");
    this.used += text.length;

    const res = await (this.opts.fetch ?? fetch)(`${this.opts.baseUrl ?? "https://openrouter.ai/api/v1"}/audio/speech`, {
      method: "POST",
      headers: { authorization: `Bearer ${this.opts.apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({
        model: this.opts.model,
        input: text,
        response_format: "mp3",
        speed: CLONE_SPEED[mood] ?? 1,
        // No `voice`: the recording is the voice.
        input_references: [
          { type: "input_audio", input_audio: { data: this.ref } },
          { type: "text", text: this.opts.refText },
        ],
      }),
    }).catch((err: unknown) => {
      this.used -= text.length;
      console.error(`[voice] OpenRouter speech: ${String(err).slice(0, 200)}`);
      throw new VoiceUnavailable("speech request failed");
    });
    if (!res.ok) {
      this.used -= text.length; // nothing was spoken
      const detail = await res.text().catch(() => "");
      console.error(`[voice] OpenRouter speech ${res.status}: ${detail.slice(0, 200)}`);
      throw new VoiceUnavailable(`OpenRouter speech ${res.status}`);
    }
    const audio = new Uint8Array(await res.arrayBuffer());
    if (audio.length < 1000) {
      this.used -= text.length;
      throw new VoiceUnavailable("speech came back empty");
    }
    writeFileSync(file, audio);
    appendFileSync(join(this.opts.cacheDir, "index.jsonl"), JSON.stringify({ file: basename(file), mood, text, model: this.opts.model, at: new Date().toISOString() }) + "\n");
    return audio;
  }
}

/** Each Grandma in her own voice: lines go to the voice for their language, or none (the client then shows text). */
export class Voices implements Speaker {
  constructor(private byLang: { lang: string; voice: Speaker }[]) {}

  get langs(): string[] {
    return this.byLang.map((v) => v.lang);
  }

  say(text: string, mood: string, lang = "en"): Promise<Uint8Array> {
    const zh = lang.startsWith("zh");
    const hit = this.byLang.find((v) => v.lang.startsWith("zh") === zh);
    if (!hit) return Promise.reject(new VoiceUnavailable(`no voice for ${lang}`));
    return hit.voice.say(text, mood, lang);
  }
}
