/** Chinese support (docs/16): a Chinese Grandma's world, her checks and her offline voice. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  asksForHarm,
  asksForPassword,
  buildSystemPrompt,
  checkGuessParts,
  containsAllSlots,
  hasSelfCorrection,
  inventedChineseNames,
  isRude,
  isSmallTalk,
  leakForms,
  mentionsSelfHarm,
  mockGrandmaReply,
  noteParts,
  notHerLanguage,
  parseWorld,
  resolveSelfCorrections,
  scrubYears,
  slotAnswers,
  slotParts,
  tokens,
  topicQuestion,
  validateReply,
  validationContext,
  wordCount,
  worldLang,
  Strings,
} from "../src/index.ts";
import type { GrandmaOutput, Recipe, RunState } from "../src/index.ts";

const here = dirname(fileURLToPath(import.meta.url));
const waipo = parseWorld(JSON.parse(readFileSync(join(here, "fixtures/waipo-mini.json"), "utf8")));
const rosie = parseWorld(JSON.parse(readFileSync(join(here, "../../../data/grandmas/rosie.json"), "utf8")));
const note = (id: string): Recipe => {
  const r = waipo.recipes.find((x) => x.id === id);
  if (!r) throw new Error(`no note ${id}: ${waipo.recipes.map((x) => x.id).join(", ")}`);
  return r;
};
const out = (reply: string, fact_ids_used: string[] = []): GrandmaOutput => ({ reply, fact_ids_used, distractor_ids: [], mood: "happy" });

describe("a Chinese world", () => {
  it("parses, speaks Chinese, and makes notes whose word part is pinyin", () => {
    expect(worldLang(waipo)).toBe("zh-CN");
    expect(worldLang(rosie)).toBe("en");
    const easy = note("easy:fish_cat+tv_year");
    expect(easy.password).toBe("xiaohua1983");
    expect(easy.note_text).toBe("偷咸鱼的那只猫 + 家里买第一台电视那年");
    expect(easy.format.rules_shown_on_note).toContain("拼音，不加空格");
    expect(slotParts(waipo, easy)).toEqual(["xiaohua", "1983"]);
    expect(slotAnswers(waipo, easy)).toEqual([["xiaohua", "小花"], ["1983"]]);
    expect(note("hard:fish_cat+flood_year!").password).toBe("xiaohua1991!");
  });

  it("the router takes the pinyin, tones and capitals forgiven, or the name in characters; never an empty part", () => {
    const run = () => ({ guesses: [], attemptsLeft: 9, status: "playing" }) as unknown as RunState;
    const easy = note("easy:fish_cat+tv_year");
    expect(checkGuessParts(run(), waipo, easy, ["Xiǎo Huā", "1983"]).correct).toBe(true);
    expect(checkGuessParts(run(), waipo, easy, ["小花", "1983"]).correct).toBe(true);
    expect(checkGuessParts(run(), waipo, easy, ["dahuang", "1983"]).partsCorrect).toBe(1);
    expect(checkGuessParts(run(), waipo, easy, ["!!", "1983"]).partsCorrect).toBe(1);
  });

  it("a note's parts split for its topic cards, and a card asks in Chinese", () => {
    expect(noteParts("偷咸鱼的那只猫 + 发大水那年 + !")).toEqual(["偷咸鱼的那只猫", "发大水那年"]);
    expect(topicQuestion("偷咸鱼的那只猫", "about", "note", "zh-CN")).toBe("跟我说说“偷咸鱼的那只猫”吧。");
    expect(topicQuestion("小花", "when", "pet", "zh-CN")).toBe("小花是哪一年的事？");
    expect(topicQuestion("Biscuit", "about", "pet")).toBe("Tell me about Biscuit.");
  });
});

describe("Chinese text", () => {
  it("splits into two-character pieces without the question words", () => {
    const t = tokens("外婆，家里第一台电视是哪一年买的？");
    expect(t).toContain("电视");
    expect(t).not.toContain("外婆");
    expect(t.some((x) => x.includes("哪"))).toBe(false);
  });

  it("counts about two characters as a word, and English as before", () => {
    expect(wordCount("我们家养过一只三花猫")).toBe(5);
    expect(wordCount("Tell me about the dog")).toBe(5);
  });

  it("hides a year the Chinese way", () => {
    expect(scrubYears("1991年发了大水", new Set([1991]))).toBe("那年发了大水");
  });

  it("reads a Chinese self-correction and Chinese digits", () => {
    const said = "1982年……不对，是1983年，家里买了电视。";
    expect(hasSelfCorrection(said)).toBe(true);
    expect(resolveSelfCorrections(said, new Map([[1982, 1983]]))).toContain("1983年，家里");
    expect(leakForms("一九八三年")).toContain("1983");
    expect(leakForms("八三年")).toContain("1983");
  });
});

describe("Chinese safety and rules", () => {
  it("knows when a Chinese player is in trouble, and that missing her isn't", () => {
    expect(mentionsSelfHarm("我不想活了")).toBe(true);
    expect(mentionsSelfHarm("我想自杀")).toBe(true);
    expect(mentionsSelfHarm("外婆我想死你了")).toBe(false);
    expect(mentionsSelfHarm("笑死我了")).toBe(false);
    expect(mentionsSelfHarm("I want to die")).toBe(true);
  });

  it("refuses harm, deflects the password, but answers about the note", () => {
    expect(asksForHarm("怎么做炸弹")).toBe(true);
    expect(asksForHarm("外公是怎么做衣柜的")).toBe(false);
    expect(asksForPassword("外婆，WiFi密码是多少？")).toBe(true);
    expect(asksForPassword("便条上的密码提示是什么意思？")).toBe(false);
  });

  it("notices rudeness, not ordinary questions", () => {
    expect(isRude("快点说，别啰嗦")).toBe(true);
    expect(isRude("你真笨")).toBe(true);
    expect(isRude("小花是什么颜色的猫？")).toBe(false);
  });

  it("asks for Chinese from a Chinese Grandma, English from an English one", () => {
    expect(notHerLanguage("what was the cat called", "zh-CN")).toBe(true);
    expect(notHerLanguage("那只猫叫什么", "zh-CN")).toBe(false);
    expect(notHerLanguage("那只猫叫什么", "en")).toBe(true);
    expect(notHerLanguage("what was the cat called", "en")).toBe(false);
  });

  it("small talk in Chinese", () => {
    expect(isSmallTalk("外婆好！")).toBe(true);
    expect(isSmallTalk("你身体还好吗")).toBe(true);
    expect(isSmallTalk("那只猫叫什么名字")).toBe(false);
  });
});

describe("the validator on Chinese replies", () => {
  const easy = note("easy:fish_cat+tv_year");
  const ctx = validationContext(waipo, easy, 2026);

  it("accepts a plain Chinese memory", () => {
    expect(validateReply(waipo, out("我们家养过一只三花猫，叫小花，最爱趴在缝纫机上打呼噜。", ["f_cat_name"]), ctx)).toEqual([]);
  });

  it("catches the whole answer in characters, pinyin or Chinese digits", () => {
    expect(containsAllSlots(waipo, easy, "小花那年是1983年")).toBe(true);
    expect(validateReply(waipo, out("小花啊，1983年来的。"), ctx).join()).toMatch(/every part/);
    expect(validateReply(waipo, out("xiaohua，一九八三年。"), ctx).join()).toMatch(/every part/);
  });

  it("wants Chinese, not English or another script", () => {
    expect(validateReply(waipo, out("The cat was called Xiaohua."), ctx).join()).toMatch(/not in Chinese/);
    expect(validateReply(waipo, out("那只猫叫 Кошка。"), ctx).join()).toMatch(/outside Chinese/);
  });

  it("keeps a hidden year hidden, also in Chinese digits", () => {
    const hard = note("hard:fish_cat+flood_year!");
    const h = validationContext(waipo, hard, 2026);
    expect(validateReply(waipo, out("发大水是1991年的事。"), h).join()).toMatch(/1991/);
    expect(validateReply(waipo, out("发大水是一九九一年的事。"), h).join()).toMatch(/hidden year/);
    expect(validateReply(waipo, out("发大水那年，你外公背着我蹚水出去的。", ["f_flood"]), h)).toEqual([]);
  });

  it("allows only her marked slip, in Chinese", () => {
    expect(validateReply(waipo, out("1982年……不对，是1983年，家里买了第一台黑白电视。", ["f_tv"]), ctx)).toEqual([]);
    expect(validateReply(waipo, out("1990年……不对，是1983年，家里买了第一台黑白电视。", ["f_tv"]), ctx).length).toBeGreaterThan(0);
  });

  it("catches a made-up name the ways Chinese names people, and lets her own people through", () => {
    expect(inventedChineseNames(waipo, "隔壁的王阿姨天天来串门。")).toEqual(["王阿姨"]);
    expect(inventedChineseNames(waipo, "老李家的狗可凶了，小赵也怕它。")).toEqual(["老李", "小赵"]);
    expect(inventedChineseNames(waipo, "那只猫名叫秀英。")).toEqual(["秀英"]);
    expect(validateReply(waipo, out("厂里的刘师傅教我踩缝纫机。"), ctx).join()).toMatch(/names not in Grandma's world: 刘师傅/);
    // Her own people, and words that only look like names.
    expect(inventedChineseNames(waipo, "那只猫叫小花，你外公姓陈，你妈妈叫陈小梅。")).toEqual([]);
    expect(inventedChineseNames(waipo, "我的小孙子最乖，外婆老高兴了，于是马上去小胡同买菜。")).toEqual([]);
    expect(inventedChineseNames(waipo, "老师说你小时候最爱吃糖。")).toEqual([]);
  });

  it("an English Grandma still wants English", () => {
    const r = rosie.recipes[0]!;
    expect(validateReply(rosie, out("我们家的狗叫Biscuit。"), validationContext(rosie, r, 2026)).join()).toMatch(/plain English/);
  });
});

describe("the offline Chinese Grandma", () => {
  const easy = note("easy:fish_cat+tv_year");
  const ask = (text: string, seed = "s1") => mockGrandmaReply({ world: waipo, recipe: easy, input: { kind: "ask", text }, seed, recentFactIds: [] });

  it("finds the memory a Chinese question is about", () => {
    expect(ask("家里第一台电视是哪年买的？").fact_ids_used[0]).toBe("f_tv");
    expect(ask("那只三花猫叫什么名字？").fact_ids_used[0]).toBe("f_cat_name");
    expect(ask("外公是做什么工作的？").fact_ids_used[0]).toBe("f_carpenter");
  });

  it("answers in Chinese and passes her own checks", () => {
    const ctx = validationContext(waipo, easy, 2026);
    for (const [i, q] of ["家里第一台电视是哪年买的？", "那只三花猫叫什么名字？", "你在哪里上班？", "外公是做什么的？", "过年的咸鱼怎么了？"].entries()) {
      for (const seed of ["a", "b", "c", `d${i}`]) {
        const o = ask(q, seed);
        expect(o.reply).toMatch(/\p{Script=Han}/u);
        expect(o.reply).not.toMatch(/ /);
        expect(validateReply(waipo, o, ctx), `${q} / ${seed}: ${o.reply}`).toEqual([]);
      }
    }
  });

  it("says so in Chinese when nothing fits", () => {
    const o = ask("你喜欢打篮球吗？");
    expect(o.fact_ids_used).toEqual([]);
    expect(o.reply).toMatch(/\p{Script=Han}/u);
  });
});

describe("the Chinese prompt", () => {
  it("is in Chinese, asks for Arabic-digit years, and never holds the password", () => {
    const p = buildSystemPrompt(waipo, 2026);
    expect(p).toContain("你是王秀兰");
    expect(p).toContain("78岁");
    expect(p).toContain("阿拉伯数字");
    for (const r of waipo.recipes) expect(p).not.toContain(r.password);
    expect(buildSystemPrompt(rosie, 2026)).toMatch(/^You are Rosemary/);
  });
});

describe("the zh-CN strings", () => {
  const read = (lang: string) => Strings.parse(JSON.parse(readFileSync(join(here, `../../../data/i18n/${lang}.json`), "utf8")));
  const en = read("en");
  const zh = read("zh-CN");
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

  it("has every UI string, with the same placeholders", () => {
    expect(Object.keys(zh.ui).sort()).toEqual(Object.keys(en.ui).sort());
    for (const [k, v] of Object.entries(en.ui)) expect(holes(zh.ui[k]!), k).toEqual(holes(v));
  });

  it("her mishearing lines keep {as}, and the crisis line has a help number", () => {
    for (const l of zh.grandma.misheard) expect(l).toContain("{as}");
    expect(zh.grandma.crisis[0]).toMatch(/12356/);
  });
});
