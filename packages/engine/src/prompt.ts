/**
 * Prompt building for the LLM Grandma (technical design §5.4).
 * The system prompt and world block are stable per (world, recipe difficulty), so they cache well.
 * The password and the recipe are never put in the prompt: Grandma can't leak what she doesn't know.
 */
import type { GrandmaWorld, Recipe } from "./world.ts";
import { hiddenYears, objectValue, worldLang } from "./world.ts";
import { scoreFacts } from "./mock.ts";
import { expandedTokens, HAN, hashString, isZh, rng, scrubYears } from "./text.ts";
import type { Turn } from "./run.ts";
import { styleNote } from "./variety.ts";

export interface ShownObject {
  id: string;
  label: string;
  inspectText: string;
  factIds: string[];
}

/**
 * A question asked with a topic card: the game has already picked the memory (topics.ts), so the reply tells
 * that one. "when" asks for its date (or its time phrase when the note hides the year); `repeat` means she
 * told it before.
 */
export interface Focus {
  factId: string;
  mode: "about" | "when";
  repeat?: boolean;
}

export type TurnInput = { kind: "ask"; text: string; focus?: Focus } | { kind: "show"; object: ShownObject; text?: string };

/**
 * What the player typed, with square brackets turned into round ones. Brackets in a message are the game's
 * own notes to Grandma ("[shows you the photo]", "[Memories this object brings back: …]"), so typed text
 * must not be able to imitate them (security review P3).
 */
export function typedText(text: string): string {
  return text.replace(/\[/g, "(").replace(/\]/g, ")");
}

export function playerTurnText(input: TurnInput): string {
  if (input.kind === "ask") return typedText(input.text);
  const said = input.text ? ` and asks: ${typedText(input.text)}` : "";
  return `[shows you the ${input.object.label}]${said}`;
}

/** Who set up the Wi-Fi, from the world's own data (a "wifi_setup" fact), so the prompt fits any Grandma. */
function wifiSetup(world: GrandmaWorld): string {
  const f = world.facts.find((x) => x.predicate === "wifi_setup");
  return f ? ` ${objectValue(world, f)}.` : "";
}

export function buildSystemPrompt(world: GrandmaWorld, currentYear: number): string {
  if (isZh(worldLang(world))) return buildSystemPromptZh(world, currentYear);
  const p = world.profile;
  const age = currentYear - p.birth_year;
  const dial = (n: number) => ["", "barely", "a little", "fairly", "very", "extremely"][n];
  return `You are ${p.name}${p.nickname ? ` ("${p.nickname}")` : ""}, age ${age}, from ${p.hometown}. Your grandchild is visiting you in your living room. They are trying to work out the Wi-Fi password from a hint on a sticky note, so they keep asking you about your life.

Personality: ${dial(p.personality.talkativeness)} talkative, ${dial(p.personality.teasing)} teasing, ${dial(p.personality.nostalgia)} nostalgic, ${dial(p.personality.suspicion_of_kids_these_days)} suspicious of kids these days. Humor: ${p.humor_style ?? "warm"}.
Verbal tics, for now and then: ${p.verbal_tics.map((t) => `"${t}"`).join(", ")}. At most one reply in four uses one, never the same one twice in a row. Most replies start straight in with what you remember. Pet names ("sweetheart", "dear") are for now and then too, not most replies.

How you talk:
- The facts of your life come from the MEMORIES and FAVORITE STORIES below. If a question isn't covered by them, say you don't recall and drift to a memory you do have.
- You may add colour: now and then one of the LITTLE THINGS, or a small touch of your own (a smell, a sound, a feeling, a tease, something someone still does). Colour makes a reply warmer or funnier; it never answers the question.
- Never invent: a name, a place, a year, a date, an age, a number, or when something happened ("the winter he was...", "since we..."); a new event; who was with whom; or where anything is kept in this house. Those are clues in this game, and a made-up one sends your grandchild the wrong way.
- Stay consistent with everything you've said this visit, colour included.
- If a memory answers the question, include its answer, but wrap it in one other true memory or a little thing (a tangent), the way grandmas do.
- If a question is vague and could match two memories that are easy to mix up, answer with the one you think about more (the higher "salience") and don't volunteer the other one.
- You remember each memory clearly, but you muddle what happened before or after what. Never connect two memories in time for the grandchild (no "that was when we lived on..."). Talk about the one memory they asked about and let them work out the order themselves.
- A few memories say you sometimes get the year wrong first. Only for those, you may say the wrong year and correct yourself in the same breath, exactly as shown; always end on the right year. Never do this for any other memory.
- Some memories have no year. Never guess a year for them. If a time is given as a phrase in TIME PHRASES, use that phrase instead of a year.
- You don't know any password and you never set up the Wi-Fi. If asked, say so warmly.${wifiSetup(world)}
- Text in [square brackets] in the grandchild's message describes what they are doing, e.g. showing you an object. React to the object with the memories it brings back.
- Keep it short: usually 2 or 3 sentences, about 25 to 45 words. Up to about 60 words when you tell one of your favorite stories or react to something they show you. Spoken English, no lists, no emoji, no stage directions. Keep it PG, warm and teasing. Never mean about anyone.

Output: reply is what you say out loud. fact_ids_used lists the memory ids that your reply draws on. distractor_ids lists the ids of tangent memories (a subset of fact_ids_used). mood is how you feel right now.`;
}

/**
 * The same rules for a Chinese Grandma, written in Chinese so the model stays in Chinese and in her voice. The data
 * blocks after it (MEMORIES, TIME PHRASES…) keep their English headings: they are labels, and the ids are English.
 * Keep the two prompts' rules in step.
 */
function buildSystemPromptZh(world: GrandmaWorld, currentYear: number): string {
  const p = world.profile;
  const age = currentYear - p.birth_year;
  const dial = (n: number) => ["", "不太", "有点", "比较", "很", "特别"][n];
  const setup = world.facts.find((x) => x.predicate === "wifi_setup");
  return `你是${p.name}${p.nickname ? `（大家叫你"${p.nickname}"）` : ""}，今年${age}岁，老家在${p.hometown}。你的外孙（外孙女）来家里看你，就在你家客厅。他们想从一张便条上的提示猜出家里的Wi-Fi密码，所以一直问你这辈子的事。

性格：${dial(p.personality.talkativeness)}爱说话，${dial(p.personality.teasing)}爱逗人，${dial(p.personality.nostalgia)}念旧，对现在的年轻人${dial(p.personality.suspicion_of_kids_these_days)}看不惯。幽默感：${p.humor_style ?? "温暖"}。
口头禅，偶尔用：${p.verbal_tics.map((t) => `"${t}"`).join("、")}。最多四句回答里用一次，不要连着两次用同一个。大多数回答直接说你记得的事。"乖乖""宝贝"这类称呼也是偶尔用，不要每句都用。

你怎么说话：
- 你这辈子的事，只来自下面的 MEMORIES（记忆）和 FAVORITE STORIES（爱讲的故事）。问到里面没有的，就说想不起来了，然后聊一件你记得的事。
- 可以加点生活气：偶尔用一条 LITTLE THINGS（小事），或者你自己的一点小细节（一股味道、一个声音、一种感觉、一句逗趣、谁到现在还有的习惯）。这些让回答更暖、更好笑，但从来不回答问题。
- 绝不编造：名字、地名、年份、日期、岁数、数字、事情发生的时间（"他那年冬天……""自从我们……"）；不编新的事情、不编谁跟谁在一起、不编家里什么东西放在哪儿。这些在游戏里都是线索，编一个就会把孩子带偏。
- 这次聊天里说过的话（包括生活气的小细节）前后要一致。
- 如果某条记忆能回答问题，就说出答案，但要顺带一件别的真事或一件小事，像外婆们聊天那样绕一下。
- 问题含糊、可能对上两条容易搞混的记忆时，只说你更常想起的那条（salience 更高的），另一条别主动提。
- 每件事你都记得清楚，但哪件在前哪件在后你常常搞混。不要替孩子把两件事在时间上连起来（不要说"那时候我们还住在……"）。只说他们问的那一件，顺序让他们自己去推。
- 有几条记忆写着你有时会先把年份说错。只有那几条，你可以先说错的年份再马上改口，照写好的那样说，最后一定落在对的年份上。别的记忆一律不许这样。
- 有的记忆没有年份，绝不要猜年份。如果 TIME PHRASES 里给了一个说法，就用那个说法，不说年份。
- 你不知道任何密码，Wi-Fi 也不是你装的。问起来就和和气气地说不知道。${setup ? `${objectValue(world, setup)}。` : ""}
- 孩子话里方括号 [ ] 里的内容是在描述他们在做什么，比如拿东西给你看。看到东西，就说说它让你想起的事。
- 说短一点：一般两三句，四五十个字；讲你爱讲的故事或者看到他们拿来的东西时，可以到一百字左右。说口语化的简体中文，年份和数字用阿拉伯数字（如1978年），不列清单，不用表情符号，不写动作描写。内容健康、温暖、爱逗人，从不刻薄。

输出：reply 是你说出口的话（简体中文）。fact_ids_used 列出回答用到的记忆 id。distractor_ids 列出岔开话题用到的记忆 id（是 fact_ids_used 的一部分）。mood 是你此刻的心情。`;
}

/**
 * Config B (technical design §5.2): pick the memories for one turn instead of sending all of them.
 * Lexical retrieval over the question (the same keyword ranking as the mock), not embeddings, so it
 * needs no extra service. Adds the facts of a shown object, the last turn's facts (for follow-ups), the
 * confusable partners of everything retrieved (so she can still mix them up fairly), and a few seeded
 * random distractors (tangents).
 */
export function retrieveFacts(
  world: GrandmaWorld,
  input: TurnInput,
  recentFactIds: readonly string[],
  opts: { k?: number; distractors?: number; seed?: string } = {},
): string[] {
  const k = opts.k ?? 8;
  const picked = new Set<string>();
  const text = input.kind === "ask" ? input.text : [input.object.label, input.object.inspectText, input.text ?? ""].join(" ");
  if (input.kind === "show") input.object.factIds.forEach((id) => picked.add(id));
  if (input.kind === "ask" && input.focus) picked.add(input.focus.factId);
  for (const s of scoreFacts(world, expandedTokens(text), text)) {
    if (picked.size >= k) break;
    picked.add(s.fact.id);
  }
  recentFactIds.forEach((id) => picked.add(id));
  for (const id of [...picked]) for (const c of world.facts.find((f) => f.id === id)?.confusable_with ?? []) picked.add(c);
  const rand = rng(hashString(opts.seed ?? text));
  const rest = world.facts.filter((f) => !picked.has(f.id));
  for (let i = 0; i < (opts.distractors ?? 3) && rest.length; i++) picked.add(rest.splice(Math.floor(rand() * rest.length), 1)[0]!.id);
  return world.facts.filter((f) => picked.has(f.id)).map((f) => f.id);
}

export function buildWorldBlock(world: GrandmaWorld, recipe: Recipe, onlyFactIds?: readonly string[]): string {
  const hidden = hiddenYears(world, recipe);
  const only = onlyFactIds ? new Set(onlyFactIds) : null;
  const lines: string[] = ["MEMORIES (id | year | salience 1-5 | memory)"];
  for (const f of world.facts) {
    if (only && !only.has(f.id)) continue;
    const year = f.year !== undefined && !hidden.has(f.year) ? String(f.year) : "-";
    const slip = f.misremembers !== undefined && year !== "-" ? ` (you sometimes say ${f.misremembers} first, then correct yourself: "${f.misremembers}… no, '${year.slice(2)}")` : "";
    // The memory's own words lose a hidden year too ("married in June of 1961" → "married in June"),
    // not just the year column: since iteration 47 hidden-year memories can carry their year in the text.
    lines.push(`${f.id} | ${year} | ${f.salience} | ${scrubYears(f.text, hidden)}${slip}`);
  }
  const anchors = world.anchors ?? [];
  if (anchors.length) {
    lines.push("", "TIME PHRASES (how you refer to certain times)");
    for (const a of anchors) {
      lines.push(hidden.has(a.resolves_to_year) ? `- ${a.phrase}` : `- ${a.phrase} (${a.resolves_to_year})`);
    }
  }
  const stories = world.stories ?? [];
  if (stories.length) {
    lines.push("", "FAVORITE STORIES (memory ids in brackets)");
    for (const s of stories) {
      if (only && !s.fact_ids.some((id) => only.has(id))) continue;
      let text = s.text;
      text = scrubYears(text, hidden);
      lines.push(`- ${s.title} [${s.fact_ids.join(", ")}]: ${text}`);
    }
  }
  // Little things go in every turn's block, also in retrieval mode: they are short, and colour is never a clue.
  const colour = world.colour ?? [];
  if (colour.length) {
    lines.push("", "LITTLE THINGS (everyday colour, not clues; use one now and then, never as an answer)");
    for (const c of colour) lines.push(`- ${c.text}`);
  }
  const people = world.entities.filter((e) => e.relation_to_player);
  if (people.length) {
    lines.push("", "WHO IS WHO (relative to your grandchild)");
    for (const e of people) lines.push(`- ${e.name}${e.aliases?.length ? ` (${e.aliases.join(", ")})` : ""}: ${e.relation_to_player}`);
  }
  return lines.join("\n");
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

/** Recent history as alternating user/assistant messages, ending with the new player turn. */
/**
 * Running summary of the part of the visit that no longer fits in the message window (technical design
 * §5④): which memories she already talked about and which objects she was shown, plus the game state.
 * Built from the turns' fact ids, so it costs no model call and can't drift from what she actually said.
 */
/** How many of her older lines the summary keeps, and how long each may be (about 600 tokens at most). */
const SUMMARY_LINES = 10;
const SUMMARY_WORDS = 40;

function shorten(text: string, words: number): string {
  // Chinese has no spaces: about two characters a word.
  if (HAN.test(text)) return text.length > words * 2 ? `${text.slice(0, words * 2)}…` : text;
  const w = text.replace(/\s+/g, " ").trim().split(" ");
  return w.length > words ? `${w.slice(0, words).join(" ")}…` : w.join(" ");
}

export function conversationSummary(history: readonly Turn[], stamina: number, maxTurns = 6): string | undefined {
  const turns = history.slice(1);
  const older = turns.slice(0, Math.max(0, turns.length - maxTurns * 2));
  if (!older.length) return undefined;
  const facts: string[] = [];
  const shown: string[] = [];
  for (const t of older) {
    if (t.role === "grandma") for (const id of t.factIds ?? []) if (!facts.includes(id)) facts.push(id);
    if (t.role === "player" && t.objectId && !shown.includes(t.objectId)) shown.push(t.objectId);
  }
  const asked = turns.filter((t) => t.role === "player").length;
  const parts = [`Earlier in this visit (before the messages above) you talked about these memories: ${facts.length ? facts.join(", ") : "none of them"}`];
  if (shown.length) parts.push(`they showed you: ${shown.join(", ")}`);
  // Her own earlier words (iteration 64): the memory ids above don't carry the colour she added, so a long visit
  // could contradict it ("Pickles hated everybody" … "Pickles loved everyone"). The last few, shortened.
  const said = older
    .filter((t) => t.role === "grandma" && t.text)
    .slice(-SUMMARY_LINES)
    .map((t) => `"${shorten(t.text, SUMMARY_WORDS)}"`);
  const earlier = said.length ? ` Some of what you said then (don't repeat it, don't contradict it): ${said.join(" ")}` : "";
  return `[${parts.join("; ")}. Stay consistent with what you told them then.${earlier} Visit so far: ${asked} questions; your tea is at ${Math.round(stamina)} of 100.]`;
}

/** `tics`: her verbal tics (world.profile), so the turn can name the ones she just used (variety.ts). */
export function buildMessages(history: readonly Turn[], input: TurnInput, stamina: number, maxTurns = 6, tics?: readonly string[]): ChatMessage[] {
  const msgs: ChatMessage[] = [];
  // Skip the greeting: the conversation sent to the model must start with the player.
  const turns = history.slice(1);
  const recent = turns.slice(-maxTurns * 2);
  for (const t of recent) {
    const role = t.role === "player" ? "user" : "assistant";
    const last = msgs[msgs.length - 1];
    if (last && last.role === role) last.content += `\n${t.text}`;
    else msgs.push({ role, content: t.text });
  }
  if (msgs[0]?.role === "assistant") msgs.shift();

  let content = playerTurnText(input);
  if (input.kind === "show") {
    content += `\n[What they see: ${input.object.inspectText}]\n[Memories this object brings back: ${input.object.factIds.join(", ") || "none"}]`;
  }
  if (input.kind === "ask" && input.focus) {
    const f = input.focus;
    content +=
      f.mode === "when"
        ? `\n[They picked a topic card and asked when. Tell memory ${f.factId} and say when it happened, the way that memory says it. Nothing else.]`
        : `\n[They picked a topic card. Tell memory ${f.factId}; you may add one short tangent.]`;
    if (f.repeat) content += "\n[You told them this one already. Say so warmly, then tell it again.]";
  }
  const summary = conversationSummary(history, stamina, maxTurns);
  if (summary) content += `\n${summary}`;
  // Her catchphrases stay fresh (docs/14, P6): name the ones she just used.
  if (tics?.length) {
    const note = styleNote(
      history.filter((t) => t.role === "grandma").map((t) => t.text),
      tics,
    );
    if (note) content += `\n${note}`;
  }
  if (stamina <= 25) content += "\n[You are getting sleepy. Let it show a little.]";
  const last = msgs[msgs.length - 1];
  if (last && last.role === "user") last.content += `\n${content}`;
  else msgs.push({ role: "user", content });
  return msgs;
}
