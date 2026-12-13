/**
 * Voice conversation:
 * - speak(): Grandma reads her lines aloud. Her voice bank comes first (voicebank.ts: her fixed lines, recorded once,
 *   free; a fresh reply gets one mood sound, with the words on screen). Then the server's paid voice when it has one in
 *   her language (iteration 53), and otherwise the browser's own voice (speechSynthesis), slower and lower by mood.
 * - listen(): the player asks by voice (SpeechRecognition). In Chrome the audio goes to Google's speech
 *   service; Settings says so. Only starts on a key press or click, never by itself.
 * Text is always on screen too, so nothing depends on hearing or speaking.
 */
import { useGame } from "./store.ts";
import { isMuted, playVoiceClip } from "./audio.ts";
import { api } from "./api.ts";
import { useSettings } from "./settings.ts";
import { grandmaFor } from "./strings.ts";
import { allBanked, bankPlan, clipBytes, loadBank } from "./voicebank.ts";

const synth: SpeechSynthesis | undefined = typeof window !== "undefined" ? window.speechSynthesis : undefined;

export const canSpeak = (): boolean => Boolean(synth);

/** The language Grandma speaks on this visit ("en" until a visit says otherwise). */
const herLang = (): string => useGame.getState().run?.lang ?? "en";
const isZhLang = (lang: string) => lang.toLowerCase().startsWith("zh");

/**
 * A warm voice in her language (English or Mandarin), or none: never a voice in another language, since an English
 * voice reading 奶奶's Chinese is gibberish. `null` means this browser has no voice in her language at all.
 */
export function pickVoice(voices: readonly SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | undefined | null {
  if (!voices.length) return undefined; // not loaded yet: let the browser choose by language
  const zh = isZhLang(lang);
  const own = voices.filter((v) => (zh ? /^(zh|cmn)/i.test(v.lang) && !/hk|tw|yue|mo/i.test(v.lang) : v.lang.toLowerCase().startsWith("en")));
  // Edge's natural Mandarin voices first (晓晓 sounds warm), then Chrome's online one, then any.
  const prefer = zh ? [/xiaoxiao.*natural|xiaoxiao.*online/i, /xiaoxiao/i, /普通话/i, /huihui/i, /yaoyao/i, /tingting/i, /female/i] : [/female/i, /zira/i, /susan/i, /samantha/i, /karen/i, /moira/i, /hazel/i, /libby/i, /aria/i, /jenny/i];
  for (const re of prefer) {
    const v = own.find((x) => re.test(x.name));
    if (v) return v;
  }
  return own[0] ?? (zh ? null : voices[0]);
}

/** Whether the server's voice speaks her language (Rosie's English one; 奶奶's Chinese one once it's set up). */
export const serverSpeaks = (health: { voice?: string; voiceLangs?: string[] } | null | undefined, lang: string) =>
  (health?.voice === "server" || health?.voice === "elevenlabs") && (health.voiceLangs ?? ["en"]).some((l) => isZhLang(l) === isZhLang(lang));

const PROSODY: Record<string, { rate: number; pitch: number }> = {
  happy: { rate: 0.95, pitch: 1.05 },
  teasing: { rate: 0.98, pitch: 1.08 },
  nostalgic: { rate: 0.86, pitch: 0.95 },
  confused: { rate: 0.9, pitch: 1.0 },
  suspicious: { rate: 0.88, pitch: 0.9 },
  worried: { rate: 0.88, pitch: 0.95 },
  sleepy: { rate: 0.78, pitch: 0.85 },
};

/** The clip playing now (ElevenLabs), and which speak() call is current, so a late answer can't talk over a newer one. */
let playing: { stop(): void } | null = null;
let turn = 0;

/** Grandma says her new lines (several lines can arrive at once: a reply, a nap, a nudge). */
export function speak(lines: string[], mood = "happy") {
  if (isMuted() || !lines.length) return;
  stopSpeaking();
  const mine = ++turn;
  const { health, run } = useGame.getState();
  const paid = Boolean(run && serverSpeaks(health, herLang()));
  const grandma = grandmaFor(isZhLang(herLang()) ? "zh-CN" : "en");
  void loadBank(grandma).then((bank) => {
    if (mine !== turn) return;
    // Her recorded lines are free. Only a line the bank lacks would go to the paid voice, when there is one.
    if (bank && (allBanked(bank, lines) || !paid)) {
      const plan = bankPlan(bank, grandma, lines, mood, mine + lines.join("").length);
      if (plan.length) return void playClips(plan, mine);
    }
    speakFresh(lines, mood, mine, paid);
  });
}

/** Plays recorded clips one after another; a newer speak() or stopSpeaking() cuts in. */
async function playClips(urls: string[], mine: number) {
  useGame.setState({ grandmaSpeaking: true });
  for (const url of urls) {
    const bytes = await clipBytes(url);
    if (mine !== turn) return;
    const clip = bytes ? await playVoiceClip(bytes).catch(() => null) : null;
    if (mine !== turn) return clip?.stop();
    if (!clip) continue;
    playing = clip;
    await clip.ended;
    if (mine !== turn) return;
  }
  playing = null;
  useGame.setState({ grandmaSpeaking: false });
}

/** Lines spoken as new audio: the server's voice in her language (paid, cached), else the browser's. */
function speakFresh(lines: string[], mood: string, mine: number, paid: boolean) {
  const { run } = useGame.getState();
  // The server's voice, when it has one in her language (each Grandma her own); otherwise the browser's.
  if (run && paid) {
    useGame.setState({ grandmaSpeaking: true }); // she's drawing breath while the audio arrives
    void api.voice(run.runId, lines, mood).then(async (mp3) => {
      if (mine !== turn) return;
      const clip = mp3 ? await playVoiceClip(mp3).catch(() => null) : null;
      if (mine !== turn) return clip?.stop();
      if (!clip) return speakWithBrowser(lines.join(" "), mood); // no key, over budget, offline: the old voice
      playing = clip;
      await clip.ended;
      if (mine === turn) {
        playing = null;
        useGame.setState({ grandmaSpeaking: false });
      }
    });
    return;
  }
  speakWithBrowser(lines.join(" "), mood);
}

function speakWithBrowser(text: string, mood: string) {
  if (!synth) return useGame.setState({ grandmaSpeaking: false });
  // speak() has already stopped anything she was saying (stopSpeaking), so she never talks over herself.
  const voice = pickVoice(synth.getVoices(), herLang());
  // No Mandarin voice on this computer: her words stay on screen rather than come out in an English voice.
  if (voice === null) return useGame.setState({ grandmaSpeaking: false });
  const u = new SpeechSynthesisUtterance(text);
  u.lang = isZhLang(herLang()) ? "zh-CN" : "en-US";
  if (voice) u.voice = voice;
  const p = PROSODY[mood] ?? PROSODY.happy!;
  u.rate = p.rate;
  u.pitch = p.pitch;
  u.volume = Math.min(1, Math.max(0, useSettings.getState().voiceVolume));
  u.onstart = () => useGame.setState({ grandmaSpeaking: true });
  u.onend = u.onerror = () => useGame.setState({ grandmaSpeaking: false });
  synth.speak(u);
}

export function stopSpeaking() {
  turn++;
  playing?.stop();
  playing = null;
  synth?.cancel();
  useGame.setState({ grandmaSpeaking: false });
}

// ---------- listening ----------

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionCtor = new () => Recognition;
const Ctor: RecognitionCtor | undefined =
  typeof window !== "undefined" ? ((window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition) : undefined;

export const canListen = (): boolean => Boolean(Ctor) && !micOffline();

/**
 * Speech recognition in Chrome sends audio to Google's service, which mainland China can't reach (12-13, phone
 * review): after one network failure the 🎤 is put away on this device instead of failing on every press.
 */
const MIC_OFFLINE = "gwp.micOffline";
export function micOffline(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(MIC_OFFLINE) === "1";
  } catch {
    return false;
  }
}
export function markMicOffline() {
  try {
    localStorage.setItem(MIC_OFFLINE, "1");
  } catch {
    /* private mode: it simply asks again next time */
  }
}

let active: Recognition | null = null;

/**
 * Listen for one question. Interim text goes to onInterim (shown in the chat box); the final text to
 * onFinal (sent to Grandma). Calling it again while listening stops it.
 */
export function listen(handlers: { onInterim(text: string): void; onFinal(text: string, confidence: number): void; onError(code: string): void }) {
  if (active) {
    active.stop();
    return;
  }
  if (!Ctor) return handlers.onError("unsupported");
  stopSpeaking(); // don't record Grandma's own voice
  const r = new Ctor();
  r.lang = isZhLang(herLang()) ? "zh-CN" : "en-US";
  r.interimResults = true;
  r.continuous = false;
  let finalText = "";
  let confidence = 1;
  r.onresult = (e) => {
    let interim = "";
    finalText = "";
    for (let i = 0; i < e.results.length; i++) {
      const res = e.results[i]!;
      if (res.isFinal) {
        finalText += res[0]!.transcript;
        confidence = Math.min(confidence, res[0]!.confidence); // the least sure part decides
      } else interim += res[0]!.transcript;
    }
    handlers.onInterim((finalText + interim).trim());
  };
  r.onerror = (e) => handlers.onError(e.error);
  r.onend = () => {
    active = null;
    useGame.setState({ listening: false });
    if (finalText.trim()) handlers.onFinal(finalText.trim(), confidence);
  };
  active = r;
  useGame.setState({ listening: true });
  r.start();
}
