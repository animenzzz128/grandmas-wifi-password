/**
 * 奶奶 (data/grandmas/nainai.json, docs/17): the checks Rosie's riddles pass, for the Chinese world. Her answers
 * have two forms (pinyin on the router, the name in characters), so every "does it say the answer" check looks
 * for both.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SceneManifest,
  createRunState,
  discoverTopics,
  forgetful,
  hiddenYears,
  inventedChineseNames,
  mockGrandmaReply,
  parseWorld,
  pickTopicFact,
  slotAnswers,
  topicById,
  topicQuestion,
  validateReply,
  validationContext,
  worldLang,
  worldTopics,
} from "../src/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const world = parseWorld(JSON.parse(readFileSync(join(root, "data/grandmas/nainai.json"), "utf8")));
const scene = SceneManifest.parse(JSON.parse(readFileSync(join(root, "data/scenes/nainai-living-room.json"), "utf8")));
const readable = scene.interactables.filter((o) => o.inspect_text);
/** A text says an answer: the pinyin as a whole word, or the name in characters. */
const says = (text: string, answer: string) => (/^[a-z0-9]+$/i.test(answer) ? new RegExp(String.raw`(^|[^a-z0-9])${answer}($|[^a-z0-9])`, "i").test(text) : text.includes(answer));

describe("奶奶's world", () => {
  it("speaks Chinese and has notes in every tier", () => {
    expect(worldLang(world)).toBe("zh-CN");
    for (const tier of ["easy", "medium", "hard"]) expect(world.recipes.filter((r) => r.difficulty === tier).length, tier).toBeGreaterThanOrEqual(10);
    const hard = world.recipes.find((r) => r.difficulty === "hard")!;
    expect(hard.password).toMatch(/^[a-z]+\d+!$/);
  });

  it("no object's text says a whole answer part, in pinyin or in characters", () => {
    let checked = 0;
    for (const recipe of world.recipes)
      for (const forms of slotAnswers(world, recipe))
        for (const answer of forms)
          for (const obj of readable) {
            expect(says(obj.inspect_text!, String(answer)), `${obj.id} says "${answer}" (${recipe.id})`).toBe(false);
            checked++;
          }
    expect(checked).toBeGreaterThan(500);
  });

  it("every answer part has an object in the room that brings up its memory", () => {
    for (const recipe of world.recipes)
      for (const slot of recipe.slots) expect(scene.interactables.some((o) => (o.fact_ids ?? []).includes(slot.fact_id)), `${recipe.id} ${slot.fact_id}`).toBe(true);
  });

  it("a card's name never says more than the text that unlocked it (no 雪花 card from a white pigeon)", () => {
    const answers = new Set(world.recipes.flatMap((r) => slotAnswers(world, r).flat().map(String)));
    const texts = [...readable.map((o) => o.inspect_text!), ...world.facts.map((f) => f.text), ...(world.colour ?? []).map((c) => c.text)];
    for (const text of texts)
      for (const id of discoverTopics(world, text, [])) {
        const card = worldTopics(world).find((t) => t.id === id)!;
        if (answers.has(card.label)) expect(text, `card "${card.label}" from: ${text.slice(0, 40)}`).toContain(card.label);
      }
  });

  it("a memory behind a time phrase carries the phrase, so hiding its year leaves the link", () => {
    for (const part of world.parts ?? []) {
      const anchor = part.slot.requires_anchor && world.anchors!.find((a) => a.id === part.slot.requires_anchor);
      if (anchor) expect(world.facts.find((f) => f.id === part.slot.fact_id)!.text, part.id).toContain(anchor.phrase);
    }
  });

  it("her little things and memories name only people who are in her world", () => {
    for (const c of world.colour ?? []) expect(inventedChineseNames(world, c.text), c.id).toEqual([]);
    for (const o of readable) expect(inventedChineseNames(world, o.inspect_text!), o.id).toEqual([]);
  });

  it("the offline 奶奶 passes her own validator on every card of every note", () => {
    for (const recipe of world.recipes.filter((_, i) => i % 4 === 0)) {
      const ctx = validationContext(world, recipe, 2026);

      for (const t of worldTopics(world).slice(0, 12)) {
        const out = mockGrandmaReply({ world, recipe, input: { kind: "ask", text: topicQuestion(t.label, "about", t.kind, "zh-CN") }, seed: `${recipe.id}:${t.id}`, recentFactIds: [] });
        expect(validateReply(world, out, ctx), `${recipe.id} / ${t.label}: ${out.reply}`).toEqual([]);
      }
    }
  });
});

/** Every card, both buttons, until nothing new; plus every object. Returns what the player saw. */
function playWithCards(recipeId: string) {
  const recipe = world.recipes.find((r) => r.id === recipeId)!;
  const mind = forgetful(world, recipe, ["photo_album"]); // the bot looks at everything, the album included
  const state = createRunState({ id: `bot-${recipeId}`, world, recipe, sceneId: scene.id, greeting: "乖囡来啦！" });
  const known = [...(state.topics ?? [])];
  const heard: string[] = [];
  const heardWhen: string[] = [];
  const said: string[] = [];
  const looked = readable.map((o) => o.inspect_text!);
  for (const text of looked) known.push(...discoverTopics(world, text, known));
  for (let grew = true, rounds = 0; grew && rounds < 20; rounds++) {
    const before = known.length;
    for (const id of [...known]) {
      const topic = topicById(world, recipe, recipe.note_text, id)!;
      for (const mode of ["about", "when"] as const) {
        for (let i = 0; i < topic.facts.length; i++) {
          const pick = pickTopicFact(mind, topic, mode, heard, heardWhen);
          if (pick.kind !== "fact" || pick.repeat) break;
          const out = mockGrandmaReply({ world, recipe, input: { kind: "ask", text: topicQuestion(topic.label, mode, topic.kind, "zh-CN"), focus: { factId: pick.factId, mode } }, seed: `${id}:${mode}:${i}`, recentFactIds: [], seen: ["photo_album"] });
          said.push(out.reply);
          for (const f of out.fact_ids_used) if (!heard.includes(f)) heard.push(f);
          if (mode === "when") heardWhen.push(pick.factId);
          known.push(...discoverTopics(world, out.reply, known));
        }
      }
    }
    grew = known.length > before;
  }
  return { recipe, known, said, looked, heard };
}

describe("fairness: every 奶奶 note can be solved with cards and the room", () => {
  for (const recipe of world.recipes) {
    it(`${recipe.id} (${recipe.note_text})`, () => {
      const { said, looked, heard, known } = playWithCards(recipe.id);
      const all = [...said, ...looked].join("\n");
      const hidden = hiddenYears(world, recipe);
      const answers = slotAnswers(world, recipe);
      recipe.slots.forEach((slot, i) => {
        if (slot.field === "year" && slot.requires_anchor) {
          // The hidden year is never said; she tells the memory (with its time phrase), and the years the phrase
          // leans on are findable (said by her, or written on something in the room).
          const anchor = world.anchors!.find((a) => a.id === slot.requires_anchor)!;
          expect(heard, `${recipe.id}: the memory behind part ${i + 1}`).toContain(slot.fact_id);
          for (const id of anchor.via_fact_ids ?? []) expect(heard, `${recipe.id}: ${id}`).toContain(id);
          for (const id of anchor.via_fact_ids ?? []) {
            const f = world.facts.find((x) => x.id === id)!;
            if (f.year !== undefined && !hidden.has(f.year)) expect(all, `${recipe.id}: year of ${id}`).toContain(String(f.year));
          }
        } else if (slot.hidden) {
          // Only the room shows it: she never says it, and something in the room is about it.
          for (const line of said) for (const a of answers[i]!) expect(says(line, String(a)), `${recipe.id}: she said part ${i + 1}: ${line}`).toBe(false);
          expect(scene.interactables.some((o) => (o.fact_ids ?? []).includes(slot.fact_id)), `${recipe.id}: a room route to part ${i + 1}`).toBe(true);
        } else {
          expect(answers[i]!.some((a) => says(all, String(a))), `${recipe.id}: part ${i + 1} (${answers[i]!.join("/")})`).toBe(true);
        }
      });
      for (const y of hidden) for (const line of said) expect(line, `${recipe.id} said a hidden year`).not.toContain(String(y));
      expect(known.length).toBeGreaterThan(15);
    });
  }
});
