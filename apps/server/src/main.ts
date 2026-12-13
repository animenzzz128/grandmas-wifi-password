import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import type { Context } from "hono";
import { createApp } from "./app.ts";
import { loadEnv, readConfig } from "./config.ts";
import { loadGameData } from "./data.ts";
import { LlmBrain, MockBrain } from "./grandma.ts";
import { BudgetBrain } from "./budget.ts";
import { RunStore } from "./store.ts";
import { readFileSync } from "node:fs";
import { ClonedVoice, GrandmaVoice, Voices, type Speaker } from "./voice.ts";

const dotenv = loadEnv();
const config = readConfig(process.env, dotenv, process.argv);
const data = loadGameData(config.dataDir);
// The LLM Grandma sits behind a daily budget and a kill-switch file; past either, the offline Grandma answers.
const brain =
  config.grandmaMode === "llm"
    ? new BudgetBrain(new LlmBrain(config.grandmaModel, { apiKey: config.apiKey!, baseURL: config.apiBaseUrl, provider: config.provider }, { modelZh: config.grandmaModelZh }), new MockBrain(), {
        dailyUsd: config.dailyBudgetUsd,
        killFile: join(config.varDir, "KILL"),
        logDir: join(config.varDir, "logs"),
      })
    : new MockBrain();
const store = new RunStore(config.varDir);
// Each Grandma's voice: Rosie's ElevenLabs one; 奶奶 cloned through OpenRouter when GRANDMA_VOICE_ZH=openrouter,
// else ElevenLabs' Chinese voice when one is set. Without any, the client plays her recorded lines and shows the rest.
const voices: { lang: string; voice: Speaker }[] = [];
const eleven = config.voice ? new GrandmaVoice({ ...config.voice, cacheDir: join(config.varDir, "voice") }) : undefined;
if (eleven) voices.push({ lang: "en", voice: eleven });
const cloned = config.voiceZh
  ? new ClonedVoice({ ...config.voiceZh, refAudio: readFileSync(config.voiceZh.refAudio), lang: "zh-CN", cacheDir: join(config.varDir, "voice", "nainai") })
  : undefined;
if (cloned) voices.push({ lang: "zh-CN", voice: cloned });
else if (eleven?.langs.includes("zh-CN")) voices.push({ lang: "zh-CN", voice: eleven });
const voice = voices.length ? new Voices(voices) : undefined;
const app = createApp({ data, brain, store, voice, asksPerMinute: config.asksPerMinute, embedOrigins: config.embedOrigins, adminToken: config.adminToken, goatcounter: config.goatcounter });

// In production the server also serves the built web client (npm run build first).
if (existsSync(config.webDist)) {
  const root = relative(process.cwd(), config.webDist);
  // Brotli/gzip copies made at build time (tools/precompress.mjs): the 3D models go out ~4x smaller (12-13, phones).
  // Hashed build files never change; models, voices and fonts keep their names, so they're cached for a day and
  // checked again; the page itself is always checked, so a new deploy shows at once.
  const cache = (file: string, c: Context) => {
    const path = file.replace(/\\/g, "/"); // Windows hands over backslashes
    c.header("Cache-Control", /\/assets\//.test(path) ? "public, max-age=31536000, immutable" : /\.(glb|gltf|bin|mp3|wav|ttf|otf|woff2?|jpg|png|webp)(\.(br|gz))?$/.test(path) ? "public, max-age=86400" : "no-cache");
  };
  app.use("/*", serveStatic({ root, precompressed: true, onFound: cache }));
  app.get("/*", serveStatic({ root, path: "index.html", onFound: cache }));
}

serve({ fetch: app.fetch, port: config.port }, (info) => {
  const mode = brain.mode === "llm" ? `LLM (${config.grandmaModel}${config.grandmaModelZh ? `; 奶奶: ${config.grandmaModelZh}` : ""}${config.provider === "openrouter" ? " via OpenRouter" : ""})` : "MOCK (no API key found; set OPENROUTER_API_KEY or ANTHROPIC_API_KEY in .env for the real Grandma)";
  console.log(`Grandma's server on http://localhost:${info.port}  ·  Grandma: ${mode}`);
  if (brain instanceof BudgetBrain) console.log(`Daily model budget: ${config.dailyBudgetUsd.toFixed(2)} (spent today: ${brain.spentToday.toFixed(4)}). Kill switch: create ${join(config.varDir, "KILL")}`);
  console.log(eleven ? `Grandma's voice: ElevenLabs (${config.voice!.model}), up to ${config.voice!.dailyChars} characters a day; lines cached in ${join(config.varDir, "voice")}` : "Grandma's voice: the browser's own (set ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID in .env for hers)");
  if (cloned) console.log(`奶奶's voice: cloned via OpenRouter (${config.voiceZh!.model}), up to ${config.voiceZh!.dailyChars} new characters a day; her library: ${join(config.varDir, "voice", "nainai")}`);
  console.log(`Play stats: ${config.adminToken ? `/admin (ADMIN_TOKEN set)` : "set ADMIN_TOKEN (16+ characters) to open /admin"} · page views: ${config.goatcounter ? "GoatCounter" : "off (GOATCOUNTER_CODE)"}`);
  console.log(`Loaded ${data.worlds.size} Grandma(s), ${data.scenes.size} scene(s). Runs and logs in ${config.varDir}`);
  // On Windows another program can hold the same port on 127.0.0.1 while this server gets [::]; then the dev
  // proxy reaches that program and the game sees "Not found." (iteration 53). Say so instead of failing quietly.
  void fetch(`http://127.0.0.1:${info.port}/api/health`)
    .then(async (res) => ((await res.json().catch(() => null)) as { grandmaMode?: string } | null)?.grandmaMode)
    .catch(() => undefined)
    .then((mode) => {
      if (!mode) console.warn(`
!! Something else answers on 127.0.0.1:${info.port}. Set API_PORT to a free port in .env (e.g. API_PORT=8788) and restart.
`);
    });
});
