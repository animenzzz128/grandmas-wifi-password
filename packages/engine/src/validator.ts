/**
 * Reply validator (technical design §5, step ⑥). Rule-based and cheap; it runs on every reply
 * from both the LLM Grandma and the mock Grandma.
 */
import type { GrandmaWorld, Recipe } from "./world.ts";
import { containsAllSlots, factById, hiddenAnswers, hiddenYears, objectValue, saysValue, worldLang } from "./world.ts";
import { chineseDigitRuns, factKeywords, foreignChars, HAN, hasSelfCorrection, isZh, leakForms, normalizeForMatch, plainText, resolveSelfCorrections, sentences, spacedDigitRuns, tokens } from "./text.ts";

export interface GrandmaOutput {
  reply: string;
  fact_ids_used: string[];
  distractor_ids: string[];
  mood: "happy" | "nostalgic" | "teasing" | "confused" | "sleepy" | "suspicious" | "worried";
}

export interface ValidationContext {
  password: string;
  /** Years Grandma may only refer to by anchor phrase (hard mode). */
  hiddenYears: Set<number>;
  currentYear: number;
  /** From the recipe: at most one fact of each group per reply (see Recipe.separate). */
  separate?: readonly (readonly string[])[];
  /** The recipe itself, for the "every part of the password" leak check. */
  recipe?: Recipe;
  /** Answers she doesn't remember on this note (Slot.hidden): only the room shows them. */
  hiddenAnswers?: readonly string[];
}

/**
 * Cheap contradiction check: a cited fact with a year whose name appears in the same sentence as a
 * different year that no other cited fact explains. (The eval's LLM judge does the thorough job.)
 */
export function contradictions(world: GrandmaWorld, t: { reply: string; factIds: readonly string[] }): string[] {
  const cited = t.factIds.map((id) => factById(world, id)).filter((f): f is NonNullable<typeof f> => Boolean(f));
  // A year she insists on (Fact.insists) is the year she tells it with: not a contradiction, it's the puzzle.
  const citedYears = new Set(cited.flatMap((f) => [f.year, f.insists]).filter((y): y is number => typeof y === "number"));
  const out: string[] = [];
  // Her allowed slips ("In 1965… no, '64") end on the right year: count the year she settles on, not the slip.
  const slips = new Map(world.facts.filter((f) => f.misremembers !== undefined && f.year !== undefined).map((f) => [f.misremembers!, f.year!] as [number, number]));
  const reply = resolveSelfCorrections(t.reply, slips);
  for (const sentence of sentences(reply)) {
    const years = (sentence.match(/\b(1[89]\d\d|20\d\d)\b/g) ?? []).map(Number);
    if (!years.length) continue;
    for (const f of cited) {
      if (typeof f.year !== "number") continue;
      const name = objectValue(world, f).toLowerCase();
      if (!name || !sentence.toLowerCase().includes(name)) continue;
      for (const y of years) if (y !== f.year && !citedYears.has(y)) out.push(`${f.id}: says ${y}, the memory says ${f.year}`);
    }
  }
  return out;
}

/** The validation context for a run of this recipe. */
export function validationContext(world: GrandmaWorld, recipe: Recipe, currentYear = new Date().getFullYear()): ValidationContext {
  return { password: recipe.password, hiddenYears: hiddenYears(world, recipe), currentYear, separate: recipe.separate ?? [], recipe, hiddenAnswers: hiddenAnswers(world, recipe) };
}

/** Everyday words that say nothing about which memory a sentence is about (stems, as `tokens` makes them). */
const GENERIC_WORDS = new Set(["came", "along", "home", "year", "first", "little", "still", "since", "every", "time", "back", "went", "made", "took", "told", "brought", "never", "always", "once", "ever"]);

/**
 * Which of these facts a reply tells, read from its text: a sentence with the fact's year (or its number, for a
 * fact that is a number) and one of the fact's own words. "In 1964 we bought the house on Maple" tells f_house.
 */
export function factsToldIn(world: GrandmaWorld, reply: string, ids: readonly string[]): string[] {
  const said = sentences(reply).map((s) => ({ nums: new Set((s.match(/\d+/g) ?? []).map(Number)), words: new Set(tokens(s)) }));
  return ids.filter((id) => {
    const fact = factById(world, id);
    if (!fact) return false;
    const n = fact.object;
    if (typeof n === "number") return said.some((s) => s.nums.has(n));
    const year = fact.year;
    if (year === undefined) return false;
    // Only telling words count: "We got married in 1961" doesn't tell the 1961 honeymoon ("Walt got soaked").
    // A Chinese key is a two-character piece (text.ts), which already names a thing ("电视", "结婚").
    const keys = [...factKeywords(world, fact)].filter((k) => !/^\d+$/.test(k) && (k.length >= 4 || (HAN.test(k) && k.length >= 2)) && !GENERIC_WORDS.has(k));
    return said.some((s) => s.nums.has(year) && keys.some((k) => s.words.has(k)));
  });
}

/** Facts from one separate-group that a reply used together. */
export function joinedFacts(used: readonly string[], separate: readonly (readonly string[])[] = []): string[][] {
  return separate.map((g) => g.filter((id) => used.includes(id))).filter((hit) => hit.length > 1);
}

const ALWAYS_OK_WORDS = new Set(
  (
    "I I'm I'd I'll I've Grandma Grandpa Granny Nana Sweetheart Sweetie Honey Dear Mom Dad Mother Father " +
    "God Lord Heavens Christmas Eve Easter Thanksgiving Sunday Monday Tuesday Wednesday Thursday Friday Saturday " +
    "January February March April May June July August September October November December " +
    "Wi-Fi WiFi Internet TV OK Oh Mr Mrs Miss PIN ID"
  ).split(" "),
);

/**
 * A capitalised word as a name: no possessive, no quote marks around it. Quotes mattered: the wedding song is
 * written 'Unchained Melody' in her memories, which made the name "Melody'" and rejected every reply that said
 * "Melody" (58 of GPT-6 Luna's retries in the first OpenRouter eval, iteration 62).
 */
function bareName(w: string): string {
  return w.replace(/^'+/, "").replace(/'+$/, "").replace(/'s$/, "");
}

const MAX_REPLY_CHARS = 700;
/** Chinese says as much in far fewer characters: about 60 English words is about 120 characters. */
const MAX_REPLY_CHARS_ZH = 300;

/** Every number and capitalized word that appears anywhere in the world's own text. */
export function worldVocabulary(world: GrandmaWorld): { numbers: Set<number>; names: Set<string> } {
  const numbers = new Set<number>();
  const names = new Set<string>();
  const texts: string[] = [
    world.profile.name,
    world.profile.nickname ?? "",
    world.profile.hometown,
    ...world.profile.verbal_tics,
    ...world.entities.flatMap((e) => [e.name, ...(e.aliases ?? [])]),
    ...world.facts.map((f) => f.text),
    ...(world.anchors ?? []).map((a) => a.phrase),
    ...(world.stories ?? []).map((s) => s.text),
  ];
  for (const f of world.facts) {
    if (f.year !== undefined) numbers.add(f.year);
    if (f.insists !== undefined) numbers.add(f.insists);
    if (typeof f.object === "number") numbers.add(f.object);
  }
  numbers.add(world.profile.birth_year);
  for (const t of texts) {
    for (const n of t.match(/\d+/g) ?? []) numbers.add(Number(n));
    for (const w of t.match(/[A-Z][a-zA-Z'-]+/g) ?? []) names.add(bareName(w));
  }
  return { numbers, names };
}

/**
 * Common surnames, for spotting a made-up name in a Chinese reply. Left out on purpose: characters that start
 * everyday words right before a title ("于是", "地方", "经常", "马上" is fine since 马 needs a title right after).
 */
const SURNAMES = "李王张刘陈杨赵黄周吴徐孙胡朱高林何郭马罗梁宋郑谢韩唐冯董萧程曹袁邓许傅沈曾彭吕苏卢蒋蔡贾丁魏薛叶阎余潘杜戴夏钟汪田任姜范姚谭廖邹熊陆郝孔白崔康毛邱秦史顾侯邵孟段钱汤尹黎乔贺赖龚";
/** What people are called after their surname: "王阿姨", "李师傅", "张老师". */
const TITLES = "阿姨|叔叔|大爷|大妈|大婶|婶子|婶婶|师傅|老师|大姐|大哥|伯伯|伯母|医生|主任|厂长|书记|同志|大夫|奶奶|爷爷|老太|老头";
/** "老王", "小李", but only as a whole word: "小孙子" and "老高兴" aren't names. */
const AFTER_NICKNAME = "，。！？、；：…“”\"'）)的家说和跟呢啊呀吧他她也就是还都在来去又跑";
const ZH_NAME_PATTERNS = [
  new RegExp(`[${SURNAMES}](?:${TITLES})`, "gu"),
  new RegExp(`[老小][${SURNAMES}](?=[${AFTER_NICKNAME}]|$)`, "gu"),
  // "名叫X", "小名叫X", "名字是X": the name itself, up to two or three characters.
  /(?<=(?:名叫|名字叫|名字是|小名叫|大名叫|小名是|大名是))\p{Script=Han}{2,3}/gu,
];

/**
 * Names in a Chinese reply that appear nowhere in her world: Chinese has no capitals, so this looks for the ways
 * people are named ("王阿姨", "老李", "名叫秀英") and checks each against everything the world itself says.
 * It catches the common inventions; the eval's judge still does the thorough job.
 */
export function inventedChineseNames(world: GrandmaWorld, reply: string): string[] {
  const known = [
    world.profile.name,
    world.profile.nickname ?? "",
    world.profile.hometown,
    ...world.profile.verbal_tics,
    ...(world.profile.small_talk ?? []),
    ...world.entities.flatMap((e) => [e.name, ...(e.aliases ?? [])]),
    ...world.facts.flatMap((f) => [f.text, f.veiled ?? ""]),
    ...(world.anchors ?? []).map((a) => a.phrase),
    ...(world.stories ?? []).map((s) => s.text),
    ...(world.colour ?? []).map((c) => c.text),
  ].join("\n");
  const found = new Set<string>();
  for (const re of ZH_NAME_PATTERNS) for (const m of reply.matchAll(re)) if (!known.includes(m[0])) found.add(m[0]);
  return [...found];
}

/** "nineteen seventy-seven" and friends. */
const SPELLED_YEAR = /\bnineteen[- ](twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/i;

export function validateReply(world: GrandmaWorld, out: GrandmaOutput, ctx: ValidationContext): string[] {
  const errors: string[] = [];
  const factIds = new Set(world.facts.map((f) => f.id));
  for (const id of [...out.fact_ids_used, ...out.distractor_ids]) {
    if (!factIds.has(id)) errors.push(`unknown fact id "${id}"`);
  }
  // Allowed self-corrections ("1962… no, 1961") count as the year she settled on.
  const corrections = new Map(world.facts.filter((f) => f.misremembers !== undefined && f.year !== undefined).map((f) => [f.misremembers!, f.year!] as const));
  // Checks read the plain form: fullwidth "１９６１" is 1961, zero-width characters are gone (security review, iteration 34).
  const reply = resolveSelfCorrections(plainText(out.reply).trim(), corrections);
  if (!reply) errors.push("empty reply");
  const lang = worldLang(world);
  const zh = isZh(lang);
  const foreign = foreignChars(reply, lang);
  if (foreign.length) errors.push(zh ? `characters outside Chinese and plain letters (${foreign.slice(0, 5).join(" ")}); write in simplified Chinese with Arabic digits` : `characters outside plain English (${foreign.slice(0, 5).join(" ")}); write in plain English letters and digits`);
  if (zh && !HAN.test(reply) && reply) errors.push("reply is not in Chinese; answer in simplified Chinese");
  const maxChars = zh ? MAX_REPLY_CHARS_ZH : MAX_REPLY_CHARS;
  if (reply.length > maxChars) errors.push(`reply too long (${reply.length} chars, max ${maxChars})`);
  if (hasSelfCorrection(reply)) errors.push("self-correction on a memory that isn't marked for one (or to the wrong year); say the year once");

  // Numbers must come from the world (plus small counts and Grandma's age). A short year ("'61") counts
  // as the full year when that year is one of her memories.
  const vocab = worldVocabulary(world);
  const age = ctx.currentYear - world.profile.birth_year;
  const shortYear = (yy: string) => [1900, 2000].map((c) => c + Number(yy)).find((y) => vocab.numbers.has(y));
  const forNumbers = reply.replace(/(^|[^\w])'(\d\d)\b/g, (m, pre: string, yy: string) => {
    const full = shortYear(yy);
    return full ? `${pre}${full}` : m;
  });
  for (const raw of [...(forNumbers.match(/\d+/g) ?? []), ...spacedDigitRuns(forNumbers)]) {
    const n = Number(raw);
    if (ctx.hiddenYears.has(n)) {
      errors.push(`said the year ${n}, which must only be given as its anchor phrase`);
    } else if (n > 12 && !vocab.numbers.has(n) && Math.abs(n - age) > 1) {
      errors.push(`number ${n} is not in Grandma's facts`);
    }
  }
  // An answer only the room shows (docs/15). The message doesn't repeat it: it goes back to the model on a retry.
  if ((ctx.hiddenAnswers ?? []).some((a) => saysValue(reply, a))) errors.push("said a part of the answer she can't remember on this note; only the room shows it");
  if (ctx.hiddenYears.size > 0 && SPELLED_YEAR.test(reply)) {
    // Spelled-out years could dodge the digit check in hard mode.
    errors.push("spelled-out year in hard mode; give years in digits, or by anchor phrase when hidden");
  }
  // The Chinese way round it: "一九六一年", or "六一年" for short.
  const zhYears = chineseDigitRuns(reply).flatMap((r) => (r.length === 4 ? [Number(r)] : r.length === 2 ? [1900 + Number(r), 2000 + Number(r)] : []));
  if (zhYears.some((y) => ctx.hiddenYears.has(y))) errors.push("said a hidden year in Chinese digits; give it only by its time phrase");

  // Chinese has no capitals: names are found by how people are named instead ("王阿姨", "老李").
  if (zh) {
    const made = inventedChineseNames(world, reply);
    if (made.length) errors.push(`names not in Grandma's world: ${made.join("、")}; only use people from your memories`);
  }
  // Capitalized words that aren't sentence-initial must be known names.
  const unknown = new Set<string>();
  for (const sentence of sentences(reply)) {
    const words = sentence.match(/[A-Za-z][A-Za-z'-]*/g) ?? [];
    words.slice(1).forEach((w) => {
      const bare = bareName(w);
      if (!/^[A-Z]/.test(bare)) return;
      if (ALWAYS_OK_WORDS.has(bare) || vocab.names.has(bare)) return;
      // "Tuesdays", "the Bakers": the plural of a known name or day is still that name (iteration 62).
      const singular = bare.replace(/s$/, "");
      if (singular !== bare && (ALWAYS_OK_WORDS.has(singular) || vocab.names.has(singular))) return;
      unknown.add(bare);
    });
  }
  if (unknown.size) errors.push(`names not in Grandma's world: ${[...unknown].join(", ")}`);

  // One link of an inference chain per reply.
  // The model's own list of memories, plus any it told without listing them (citing nothing doesn't skip the rule).
  const told = [...new Set([...out.fact_ids_used, ...factsToldIn(world, reply, (ctx.separate ?? []).flat())])];
  for (const hit of joinedFacts(told, ctx.separate)) {
    errors.push(`used ${hit.join(" and ")} together; tell just one of these memories per reply and let the grandchild ask a follow-up`);
  }

  // Contradiction: a cited memory said with the wrong year in the same sentence.
  for (const c of contradictions(world, { reply, factIds: out.fact_ids_used })) errors.push(`contradicts a memory: ${c}`);

  // Leak checks: the password forwards or backwards (ignoring case, spaces and punctuation), or every part of it,
  // also when parts are said another way ('61, "nineteen sixty-one", "four one two", "B-i-s-c-u-i-t").
  const pw = normalizeForMatch(ctx.password);
  const forms = leakForms(reply);
  const said = normalizeForMatch(reply); // already ignores spaces and dashes: "B-i-s-c-u-i-t 1961" is caught here
  if (pw.length >= 4 && (said.includes(pw) || said.includes([...pw].reverse().join("")))) errors.push("reply contains the password");
  else if (ctx.recipe && containsAllSlots(world, ctx.recipe, forms)) errors.push("reply contains every part of the password; give one memory at a time");

  return errors;
}
