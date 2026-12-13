/** A Chinese Grandma through the HTTP API (mock brain): her lines, her checks and her router (docs/16). */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { AskResponse, GuessResponse, RunView, parseWorld } from "@gwp/engine";
import { createApp } from "../src/app.ts";
import { readConfig } from "../src/config.ts";
import { loadGameData } from "../src/data.ts";
import { MockBrain } from "../src/grandma.ts";
import { RunStore } from "../src/store.ts";

const here = dirname(fileURLToPath(import.meta.url));
const base = loadGameData(readConfig({}, {}).dataDir);
const waipo = parseWorld(JSON.parse(readFileSync(join(here, "../../../packages/engine/test/fixtures/waipo-mini.json"), "utf8")));
// She has no room of her own yet: borrow Rosie's for the visit (these tests only talk and guess).
const data = {
  ...base,
  worlds: new Map([...base.worlds, [waipo.id, waipo]]),
  sceneForWorld: new Map([...base.sceneForWorld, [waipo.id, base.sceneForWorld.get("rosie")!]]),
};
const newApp = () => createApp({ data, brain: new MockBrain(), store: new RunStore(null), asksPerMinute: 1000 });
const han = /\p{Script=Han}/u;

async function post(app: ReturnType<typeof newApp>, path: string, payload: unknown) {
  const res = await app.request(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  return { status: res.status, json: JSON.parse(await res.text()) as unknown };
}

async function visit(grandmaId: string, recipeId: string) {
  const app = newApp();
  const run = RunView.parse((await post(app, "/api/runs", { grandmaId, recipeId })).json);
  const ask = async (text: string, topic?: { id: string; mode: "about" | "when" }) => AskResponse.parse((await post(app, `/api/runs/${run.runId}/ask`, { text, ...(topic ? { topic } : {}) })).json);
  const guess = async (parts: string[]) => GuessResponse.parse((await post(app, `/api/runs/${run.runId}/guess`, { parts })).json);
  return { run, ask, guess };
}

describe("a Chinese Grandma (API)", () => {
  it("loads both string files", () => {
    expect([...base.stringsByLang.keys()].sort()).toEqual(["en", "zh-CN"]);
  });

  it("greets in Chinese and shows a Chinese note with pinyin rules", async () => {
    const { run } = await visit("waipo-mini", "easy:fish_cat+tv_year");
    expect(run.greeting).toMatch(han);
    expect(run.note.text).toBe("偷咸鱼的那只猫 + 家里买第一台电视那年");
    expect(run.note.rules).toContain("拼音，不加空格");
    expect(run.topics[0]!.label).toBe("偷咸鱼的那只猫");
  });

  it("answers Chinese questions from her memories, and her canned lines are Chinese", async () => {
    const { ask } = await visit("waipo-mini", "easy:fish_cat+tv_year");
    const tv = await ask("家里第一台电视是哪年买的？");
    expect(tv.reply).toMatch(/1983/);
    expect(tv.cost).toBeGreaterThan(0);
    const pw = await ask("外婆，WiFi密码是多少？");
    expect(pw.reply).toMatch(han);
    expect(pw.mood).toBe("suspicious");
    const card = await ask("跟我说说吧", { id: "note_0", mode: "about" });
    expect(card.reply).toMatch(/咸鱼/);
  });

  it("asks for Chinese, free, when the player writes English", async () => {
    const { ask } = await visit("waipo-mini", "easy:fish_cat+tv_year");
    const r = await ask("what was the cat called?");
    expect(r.cost).toBe(0);
    expect(r.reply).toMatch(/中文/);
  });

  it("answers a Chinese self-harm mention with help resources, free, and not a missing-you", async () => {
    const { ask } = await visit("waipo-mini", "easy:fish_cat+tv_year");
    const r = await ask("我不想活了");
    expect(r.cost).toBe(0);
    expect(r.reply).toMatch(/12356/);
    const love = await ask("外婆我想死你了");
    expect(love.reply).not.toMatch(/12356/);
  });

  it("the router takes pinyin and answers in Chinese", async () => {
    const { guess } = await visit("waipo-mini", "easy:fish_cat+tv_year");
    const wrong = await guess(["dahuang", "1983"]);
    expect(wrong.correct).toBe(false);
    const right = await guess(["Xiao Hua", "1983"]);
    expect(right.correct).toBe(true);
    expect(right.line).toMatch(han);
  });

  it("Rosie still speaks English", async () => {
    const { run, ask } = await visit("rosie", "r_easy");
    expect(run.greeting).not.toMatch(han);
    expect((await ask("那只狗叫什么？")).reply).toMatch(/English/);
  });
});

describe("server errors in the player's language", () => {
  it("sends a code with each player-facing error, and both string files can show every code", async () => {
    const src = readFileSync(join(here, "../src/app.ts"), "utf8");
    const codes = new Set([...src.matchAll(/new HttpError\([^;]*?, "([a-z_]+)"\)/g), ...src.matchAll(/code(?: = |: )"([a-z_]+)"/g), ...src.matchAll(/, "([a-z_]+)"\);\n/g)].map((m) => m[1]!));
    expect(codes.size).toBeGreaterThanOrEqual(15);
    for (const lang of ["en", "zh-CN"]) {
      const ui = base.stringsByLang.get(lang)!.ui as Record<string, string>;
      for (const code of codes) expect(ui[`server.${code}`], `${lang} server.${code}`).toBeTruthy();
    }
    const app = newApp();
    const missing = await post(app, "/api/runs/nope/ask", { text: "hi" });
    expect(missing).toMatchObject({ status: 404, json: { code: "no_visit" } });
  });
});
