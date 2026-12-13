/** Small text helpers shared by the rules, the validator and the mock Grandma. */
import type { Fact, GrandmaWorld } from "./world.ts";
import { entityById } from "./world.ts";

const STOPWORDS = new Set(
  (
    "a an the and or but if of to in on at by for with from up about into over after before " +
    "is are was were be been being am do does did done have has had having " +
    "i me my mine you your yours he him his she her hers it its we us our they them their " +
    "what which who whom whose when where why how this that these those there here " +
    "can could would should will shall may might must not no yes so very just really " +
    "tell say said know remember think ever any some all one grandma granny nana please oh well"
  ).split(" "),
);

/**
 * Very light stemming: enough for "dogs" ~ "dog", "married" ~ "marri", and "sledding" ~ "sled" (a doubled
 * consonant left by "-ing"/"-ed" is undone, except l, s and z: "falling" stays "fall"; review 44, F5).
 */
export function stem(word: string): string {
  let w = word.toLowerCase();
  let cut = false;
  if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
  else if (w.length > 4 && w.endsWith("ed")) [w, cut] = [w.slice(0, -2), true];
  else if (w.length > 5 && w.endsWith("ing")) [w, cut] = [w.slice(0, -3), true];
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (cut && /([b-df-hj-km-np-rtv-y])\1$/.test(w)) w = w.slice(0, -1);
  return w;
}

/** Synonyms map a player's word onto the words facts tend to use. Keys and values are stems. */
const SYNONYMS: Record<string, string[]> = {
  dog: ["pet", "puppy", "beagle", "spaniel"],
  puppy: ["dog", "pet"],
  pet: ["dog", "cat"],
  cat: ["pet"],
  marri: ["wedding"],
  marry: ["wedding"],
  wed: ["marri"],
  win: ["won"],
  won: ["win"],
  meet: ["met"],
  met: ["meet"],
  husband: ["grandpa", "walt"],
  grandpa: ["walt", "husband"],
  grandfather: ["grandpa", "walt"],
  mom: ["linda", "mother"],
  mother: ["mom"],
  uncle: ["michael", "stan"],
  street: ["home", "apartment", "avenue", "house"],
  live: ["home", "apartment", "house", "street"],
  liv: ["home", "apartment", "house", "street"],
  // Not "street"/"avenue": then "What's your house number?" ranked the Maple house over its number (F7).
  house: ["home"],
  address: ["number", "street", "avenue"],
  number: ["address"],
  job: ["work", "operator", "cook"],
  work: ["job"],
  nickname: ["call"],
  call: ["nickname"],
  bird: ["sparrow", "nickname"],
  name: ["call"],
  knot: ["marri", "wedding"],
  sock: ["biscuit"],
  thief: ["stole"],
  tv: ["television", "color"],
  television: ["tv"],
  crooked: ["number", "mailbox"],
  snow: ["snowstorm", "winter", "sledding"],
  winter: ["snow", "snowstorm"],
  // Chinese (two-character pieces, as hanTokens makes them).
  外公: ["老伴", "姥爷"],
  爷爷: ["老伴", "老头子"],
  姥爷: ["外公", "老伴"],
  老伴: ["外公", "爷爷"],
  老头: ["外公", "爷爷", "老伴"],
  结婚: ["婚礼", "出嫁", "嫁给"],
  婚礼: ["结婚"],
  出嫁: ["结婚"],
  嫁给: ["结婚"],
  电视: ["视机"],
  生日: ["出生"],
  出生: ["生日"],
  搬家: ["搬到", "新家", "房子"],
  房子: ["新家", "住在"],
  住在: ["房子", "新家"],
  小狗: ["狗狗"],
  狗狗: ["小狗"],
  小猫: ["猫咪"],
  猫咪: ["小猫"],
  工作: ["单位"],
  上班: ["工作", "单位"],
  单位: ["工作"],
  名字: ["小名", "外号"],
  小名: ["名字", "外号"],
  外号: ["小名"],
};

/** A world's language: "en" (the default) or "zh-CN". The same name as its data/i18n file. */
export type Lang = "en" | "zh-CN";

export const isZh = (lang: string | undefined): boolean => (lang ?? "").startsWith("zh");

/** Chinese characters (Han script), for the checks that treat Chinese differently. */
export const HAN = /\p{Script=Han}/u;

/**
 * Chinese words that say nothing about which memory a question is about: question words, pronouns, particles and
 * words for her (the Chinese side of STOPWORDS). Longer ones first, so "什么时候" goes before "什么".
 */
const ZH_STOP = (
  "什么时候 为什么 怎么样 是不是 有没有 能不能 可不可以 " +
  "什么 怎么 哪里 哪儿 哪个 哪一年 哪年 多少 知道 记得 告诉 外婆 奶奶 姥姥 阿婆 婆婆 一下 时候 可以 还是 那个 这个 那些 这些 " +
  "我们 你们 他们 她们 咱们 以前 后来 就是 已经 还有 一个 请问 跟我 给我 说说 讲讲 " +
  "的 了 吗 呢 吧 啊 呀 嘛 哦 哈 是 你 您 我 他 她 它 在 和 跟 与 就 都 也 还 又 请 说 讲 问 个 过 着 谁 哪 那 这 啥 呗 么"
)
  .split(" ")
  .filter(Boolean)
  .sort((a, b) => b.length - a.length);
const ZH_STOP_RE = new RegExp(ZH_STOP.join("|"), "g");

/**
 * Chinese has no spaces, so a run of characters becomes its two-character pieces ("第一台电视" → 第一 一台 台电 电视)
 * after the stop words are cut out; a single character left on its own counts as itself. Overlapping pairs need no
 * dictionary, and a memory and a question that share a word share its pair.
 */
function hanTokens(text: string): string[] {
  const out: string[] = [];
  for (const run of text.replace(ZH_STOP_RE, " ").match(/\p{Script=Han}+/gu) ?? []) {
    if (run.length === 1) out.push(run);
    for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
  }
  return out;
}

export function tokens(text: string): string[] {
  const latin = (text.toLowerCase().match(/[a-z0-9']+/g) ?? [])
    .map((w) => w.replace(/'s$/, "").replace(/'/g, ""))
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .map(stem);
  return HAN.test(text) ? [...latin, ...hanTokens(text)] : latin;
}

/** "the year we said 'I do'": both words are stopwords, but together they mean the wedding (F11). */
const I_DO = /(said|say|saying)\s+['"‘“]?i do\b|['"‘“]i do['"’”]/i;

export function expandedTokens(text: string): Set<string> {
  const out = new Set<string>();
  if (I_DO.test(text)) for (const w of ["wedding", "marri"]) out.add(stem(w));
  for (const t of tokens(text)) {
    out.add(t);
    for (const s of SYNONYMS[t] ?? []) out.add(stem(s));
  }
  return out;
}

/** Keywords that describe a fact: its text, predicate, tags and the names of its entities. */
export function factKeywords(world: GrandmaWorld, fact: Fact): Set<string> {
  const parts: string[] = [fact.text, fact.predicate.replace(/_/g, " "), ...(fact.tags ?? [])];
  for (const id of [fact.subject, typeof fact.object === "string" ? fact.object : ""]) {
    const e = id ? entityById(world, id) : undefined;
    if (e) parts.push(e.name, ...(e.aliases ?? []), e.relation_to_player ?? "");
  }
  return new Set(tokens(parts.join(" ")));
}

/**
 * Take hidden years out of a memory or story so the sentence still reads: "married in June of 1961 at…"
 * becomes "married in June at…", "the county fair in 1958, Walt…" becomes "the county fair, Walt…". Only a
 * bare year left over becomes "that year". Used by the offline Grandma and the model's prompt alike.
 */
export function scrubYears(text: string, hidden: ReadonlySet<number>): string {
  let t = text;
  // Chinese: "1961年6月" becomes "那年6月", "在1961年" becomes "在那年".
  for (const y of hidden) t = t.replace(new RegExp(`${y}\\s*年`, "g"), "那年");
  for (const y of hidden) t = t.replace(new RegExp(`,?\\s(?:in|of)\\s${y}\\b`, "g"), "").replaceAll(String(y), HAN.test(t) ? "那年" : "that year");
  return t;
}

/** Lowercase letters, digits and Chinese characters only; accents dropped ("Xiǎo Huā" → "xiaohua"). */
export function normalizeForMatch(text: string): string {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9\p{Script=Han}]/gu, "");
}

/** Words in a text. Chinese has no spaces: two characters count as about one word. */
export function wordCount(text: string): number {
  const han = text.match(/\p{Script=Han}/gu)?.length ?? 0;
  const rest = han ? text.replace(/\p{Script=Han}+/gu, " ") : text;
  return rest.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length + Math.ceil(han / 2);
}

/** Sentences, split at English and Chinese sentence ends (Chinese ones need no space after them). */
export function sentences(text: string): string[] {
  return text.split(/(?<=[.!?…])\s+|(?<=[。！？])\s*|\n+/).filter((s) => s.trim());
}

/** Deterministic PRNG (mulberry32) so mock replies and tests are reproducible. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function pick<T>(items: readonly T[], rand: () => number): T {
  if (items.length === 0) throw new Error("pick from empty list");
  return items[Math.floor(rand() * items.length)] as T;
}

/** True if the text still has a "WRONG… no, RIGHT" year correction in it. */
/**
 * "1962… no, '61" and the Chinese "1962年……不对，是1961年": a wrong year, a word taking it back, the right one.
 * Groups: 1 the wrong year, 2 a short right year ("'61"), 3 a full right year.
 */
const CORRECTION = String.raw`\b(1[89]\d\d|20\d\d)年?\s*(?:[….]+|,|，|—+|-)?\s*(?:no|wait|oh no|不对|不是|不不|哦不|错了)[,!.，！。]?\s*(?:it was\s+|是|应该是)?(?:'(\d\d)|(1[89]\d\d|20\d\d))\b`;

export function hasSelfCorrection(text: string): boolean {
  return new RegExp(CORRECTION, "i").test(text);
}

/**
 * Self-corrections (game design §3.2): "It was 1962… no, '61." Replaces each "WRONG… no, RIGHT" with just
 * RIGHT, so year checks and the notebook see the year she settled on. With `allowed` (wrong → right),
 * only those exact pairs count; anything else is left alone (and then fails the usual checks).
 */
export function resolveSelfCorrections(text: string, allowed?: ReadonlyMap<number, number>): string {
  const re = new RegExp(CORRECTION, "gi");
  return text.replace(re, (whole, wrongS: string, short?: string, full?: string) => {
    const wrong = Number(wrongS);
    const right = full ? Number(full) : Math.floor(wrong / 100) * 100 + Number(short);
    if (right === wrong) return whole;
    if (allowed && allowed.get(wrong) !== right) return whole;
    return String(right);
  });
}

/**
 * The text as plain characters: fullwidth and other compatibility forms folded to ASCII ("Ｂｉｓ１９" → "Bis19")
 * and invisible format characters (zero-width spaces and joiners) removed. Every check reads this form, so
 * look-alike characters can't carry a password past them (security review, iteration 34).
 */
export function plainText(text: string): string {
  return text.normalize("NFKC").replace(/\p{Cf}/gu, "");
}

/**
 * Letters outside the world's scripts and digits other than 0–9 (after `plainText`): look-alikes the checks can't
 * read. English worlds read Latin only; Chinese worlds read Chinese characters too.
 */
export function foreignChars(text: string, lang?: string): string[] {
  const ok = isZh(lang) ? /[0-9]|\p{Script=Latin}|\p{Script=Han}/u : /[0-9]|\p{Script=Latin}/u;
  return [...new Set(text.match(/[\p{L}\p{N}]/gu)?.filter((c) => !ok.test(c)) ?? [])];
}

const ZH_DIGITS = "零一二三四五六七八九";

/** Chinese digits said one at a time ("一九六一", "四一二") as Arabic ones; 〇 is zero too. */
export function chineseDigitRuns(text: string): string[] {
  return [...text.matchAll(/[零〇一二三四五六七八九]{2,}/g)].map((m) => [...m[0]].map((c) => (c === "〇" ? "0" : String(ZH_DIGITS.indexOf(c)))).join(""));
}

/** Single digits said one at a time ("1 9 6 1", "4-1-2") joined into one number. */
export function spacedDigitRuns(text: string): string[] {
  return [...text.matchAll(/\b\d(?:[\s.,\-–]+\d\b){2,}/g)].map((m) => m[0].replace(/\D/g, ""));
}

const DIGIT_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const TEENS = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

/** "sixty-one" → 61, "twelve" → 12, "seven" → 7; undefined if it isn't a number under 100. */
function wordsUnder100(s: string): number | undefined {
  const w = s.toLowerCase().split(/[\s-]+/).filter(Boolean);
  if (w.length === 1) {
    const d = DIGIT_WORDS.indexOf(w[0]!);
    if (d >= 0) return d;
    const t = TEENS.indexOf(w[0]!);
    if (t >= 0) return 10 + t;
    const tens = TENS.indexOf(w[0]!);
    return tens >= 2 ? tens * 10 : undefined;
  }
  if (w.length === 2) {
    const tens = TENS.indexOf(w[0]!);
    const d = DIGIT_WORDS.indexOf(w[1]!);
    if (tens >= 2 && d >= 1) return tens * 10 + d;
  }
  return undefined;
}

const UNDER_100 = String.raw`(?:(?:${TENS.slice(2).join("|")})(?:[\s-]+(?:${DIGIT_WORDS.slice(1).join("|")}))?|${TEENS.join("|")}|${DIGIT_WORDS.join("|")})`;

/**
 * Other ways a reply can spell out an answer part, for the leak check (technical design §5⑥d):
 * short years ('61 → 1961 and 2061), spelled years ("nineteen sixty-one" → 1961), runs of digit words
 * ("four one two" → 412), digits one at a time ("1 9 6 1" → 1961) and letter-by-letter words ("B-i-s-c-u-i-t" → Biscuit). Returns the text with
 * those forms added, so a check that looks for the plain forms also catches them.
 */
export function leakForms(text: string): string {
  const extra: string[] = [];
  for (const m of text.matchAll(/['’‘](\d\d)\b/g)) extra.push(`19${m[1]}`, `20${m[1]}`);
  const year = new RegExp(String.raw`\b(nineteen|twenty)[\s-]+(?:hundred[\s-]+(?:and[\s-]+)?)?(${UNDER_100})\b`, "gi");
  for (const m of text.matchAll(year)) {
    const n = wordsUnder100(m[2]!);
    if (n !== undefined) extra.push(String((m[1]!.toLowerCase() === "nineteen" ? 1900 : 2000) + n));
  }
  const digits = new RegExp(String.raw`\b(?:${DIGIT_WORDS.join("|")})(?:[\s,-]+(?:${DIGIT_WORDS.join("|")}))+\b`, "gi");
  for (const m of text.matchAll(digits)) extra.push(m[0].toLowerCase().split(/[\s,-]+/).map((w) => DIGIT_WORDS.indexOf(w)).join(""));
  for (const m of text.matchAll(/\b[A-Za-z](?:[\s.\-–]+[A-Za-z]\b){2,}/g)) extra.push(m[0].replace(/[^A-Za-z]/g, ""));
  extra.push(...spacedDigitRuns(text));
  // Chinese: "一九六一年" → 1961, "四一二号" → 412, and a short year "六一年" → 61, 1961 and 2061.
  for (const run of chineseDigitRuns(text)) extra.push(...(run.length === 2 ? [run, `19${run}`, `20${run}`] : [run]));
  return extra.length ? `${text} ${extra.join(" ")}` : text;
}
