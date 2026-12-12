/**
 * Run state and the pure state transitions. The server stores RunState and only ever sends RunView
 * (see api.ts) to the client.
 */
import type { Difficulty, GrandmaWorld, Recipe } from "./world.ts";
import { RULES } from "./rules.ts";
import { progressFacts, slotAnswers } from "./world.ts";
import { startingTopics } from "./topics.ts";
import { normalizeForMatch } from "./text.ts";

export type RunStatus = "playing" | "solved" | "failed" | "bedtime";

export type Mood = "happy" | "nostalgic" | "teasing" | "confused" | "sleepy" | "suspicious" | "worried";

export interface Turn {
  role: "player" | "grandma";
  text: string;
  /** For player turns made by showing an object. */
  objectId?: string;
  factIds?: string[];
  mood?: Mood;
}

export interface RunState {
  id: string;
  worldId: string;
  recipeId: string;
  difficulty: Difficulty;
  sceneId: string;
  stamina: number;
  naps: number;
  attemptsLeft: number;
  cookies: number;
  cookiesUsed: number;
  questionCount: number;
  lastFactIds: string[];
  history: Turn[];
  guesses: string[];
  /** Accessibility: tea doesn't drain (no naps, no bedtime). Shown on the result card. */
  relaxed?: boolean;
  /** Consecutive turns that touched none of the recipe's chain facts (for nudges). */
  stall?: number;
  /** How many nudges Grandma has given (which line comes next). */
  nudges?: number;
  /** Questions since Grandma last misheard a spoken question (voice mode, see mishear.ts). */
  sinceMishear?: number;
  /** The player put on Grandma's reading glasses (once per visit): the smudged note is readable. */
  glassesOn?: boolean;
  /** Daily Grandma number (game design §5) when this visit is the daily puzzle. */
  daily?: number;
  /** Fallback replies so far that cost nothing (capped at RULES.maxFreeFallbacks). */
  freeFallbacks?: number;
  /** Play events already logged for this visit ("inspect:sled"), so each is logged once (design plan E3). */
  events?: string[];
  /** Topic cards the player has, in the order they appeared (topics.ts). */
  topics?: string[];
  /** Cards that appeared and haven't been asked about yet (shown as NEW). */
  freshTopics?: string[];
  /** Every memory Grandma has told this visit (cards tell the next untold one). */
  heard?: string[];
  /** Memories she has given a date for through "When was that?". */
  heardWhen?: string[];
  /** The card of the last question, if it was asked with a card (asking about it again is a follow-up). */
  lastTopic?: string;
  /** How many lines each canned bank has used this visit (they go round in order; iteration 56). */
  lineTurns?: Record<string, number>;
  /** Cards her last reply mentioned: asking one next is a follow-up (iteration 56, review 2 F8). */
  lastMentioned?: string[];
  /** Calls made to Uncle Michael this visit. */
  calls?: number;
  status: RunStatus;
  createdAt: string;
  endedAt?: string;
}

export function createRunState(args: {
  id: string;
  world: GrandmaWorld;
  recipe: Recipe;
  sceneId: string;
  greeting: string;
  relaxed?: boolean;
  daily?: number;
  now?: Date;
}): RunState {
  return {
    id: args.id,
    worldId: args.world.id,
    recipeId: args.recipe.id,
    difficulty: args.recipe.difficulty,
    sceneId: args.sceneId,
    stamina: RULES.maxStamina,
    naps: 0,
    attemptsLeft: RULES.attempts,
    cookies: RULES.cookies,
    cookiesUsed: 0,
    questionCount: 0,
    lastFactIds: [],
    history: [{ role: "grandma", text: args.greeting, mood: "happy" }],
    guesses: [],
    status: "playing",
    relaxed: args.relaxed || undefined,
    daily: args.daily,
    topics: startingTopics(args.world, args.recipe),
    freshTopics: [],
    heard: [],
    heardWhen: [],
    createdAt: (args.now ?? new Date()).toISOString(),
  };
}

export interface CostOutcome {
  napped: boolean;
  bedtime: boolean;
}

/** Spend stamina for one question. Grandma answers first, then naps if the teacup is empty. */
export function spendStamina(state: RunState, cost: number, now = new Date()): CostOutcome {
  state.questionCount += 1;
  if (state.relaxed) return { napped: false, bedtime: false };
  state.stamina -= cost;
  if (state.stamina > 0) return { napped: false, bedtime: false };
  state.naps += 1;
  if (state.naps >= RULES.maxNaps) {
    state.stamina = 0;
    state.status = "bedtime";
    state.endedAt = now.toISOString();
    return { napped: true, bedtime: true };
  }
  state.stamina = RULES.napRefill;
  return { napped: true, bedtime: false };
}

/**
 * The visit ends at the question cap (RULES.maxQuestionsPerRun), even in relaxed mode where tea never
 * runs out: Grandma goes to bed and the result card shows. Returns true if this turn ended it.
 */
export function endAtQuestionCap(state: RunState, now = new Date()): boolean {
  if (state.status !== "playing" || state.questionCount < RULES.maxQuestionsPerRun) return false;
  state.status = "bedtime";
  state.endedAt = now.toISOString();
  return true;
}

/**
 * Give Grandma the cookie. While her tea is still high she says "save it for later" and the player keeps
 * it: eating it then would waste most of its 25 points, silently (review, iteration 40).
 */
export function giveCookie(state: RunState): "given" | "none" | "full" {
  if (state.cookies <= 0) return "none";
  if (state.stamina >= RULES.cookieRefuseAt) return "full";
  state.cookies -= 1;
  state.cookiesUsed += 1;
  state.stamina = Math.min(RULES.maxStamina, state.stamina + RULES.cookieStamina);
  return "given";
}

/**
 * Put on Grandma's reading glasses (GDD §4). They only help when the note has a smudged part; they
 * don't get used up if there is nothing to read.
 */
export function wearGlasses(state: RunState, recipe: Recipe): "on" | "already" | "not_needed" {
  if (state.glassesOn) return "already";
  if (!recipe.smudged_text) return "not_needed";
  state.glassesOn = true;
  return "on";
}

/** What the note shows right now: smudged until the glasses go on. */
export function noteText(state: RunState, recipe: Recipe): { text: string; smudged: boolean } {
  const smudged = Boolean(recipe.smudged_text) && !state.glassesOn;
  return { text: smudged ? recipe.smudged_text! : recipe.note_text, smudged };
}

/**
 * The scene objects the player has looked at closely or shown Grandma this visit (and the one being shown now): what
 * memories with Fact.revealed_by need before she tells them properly.
 */
export function seenObjects(state: Pick<RunState, "events" | "history">, showing?: string): string[] {
  const seen = new Set<string>();
  for (const e of state.events ?? []) if (e.startsWith("inspect:")) seen.add(e.slice("inspect:".length));
  for (const t of state.history) if (t.objectId) seen.add(t.objectId);
  if (showing) seen.add(showing);
  return [...seen];
}

/** Exact match, as a real router would do. Leading/trailing spaces are forgiven; so are pinyin tone marks. */
const norm = normalizeForMatch;

export interface PartsResult {
  correct: boolean;
  partsCorrect: number;
  partsTotal: number;
  /** Easy and Medium only: which parts were right (Hard says how many, not which). Design plan A5. */
  partsRight?: boolean[];
}

/**
 * Guess by slots, the way the note is laid out ([name] + [year] + !). The game assembles the password, so
 * case, spaces and punctuation never cost a guess. A wrong guess says how many parts were right (partial
 * confirmation, as in Golden Idol / Obra Dinn), and on Easy and Medium which ones (design plan A5).
 */
export function checkGuessParts(state: RunState, world: GrandmaWorld, recipe: Recipe, parts: readonly string[], now = new Date()): PartsResult {
  const expected = slotAnswers(world, recipe);
  // An empty part (or one of only punctuation) is never right, even against an answer that normalizes to nothing.
  const right = expected.map((ok, i) => parts[i] !== undefined && norm(parts[i]!) !== "" && ok.some((e) => norm(parts[i]!) === norm(e)));
  const partsCorrect = right.filter(Boolean).length;
  const correct = partsCorrect === expected.length && parts.length === expected.length;
  state.guesses.push(parts.join(" + "));
  if (correct) {
    state.status = "solved";
    state.endedAt = now.toISOString();
  } else {
    state.attemptsLeft -= 1;
    if (state.attemptsLeft <= 0) {
      state.status = "failed";
      state.endedAt = now.toISOString();
    }
  }
  const which = recipe.difficulty === "easy" || recipe.difficulty === "medium";
  return { correct, partsCorrect, partsTotal: expected.length, ...(which ? { partsRight: right } : {}) };
}

/**
 * Track whether the player is getting anywhere. Returns the nudge line to say now, if any: after
 * `after` turns in a row that used none of the recipe's chain facts.
 */
export function stallNudge(state: RunState, world: GrandmaWorld, recipe: Recipe, usedFactIds: readonly string[], after = 3): string | undefined {
  const chain = progressFacts(world, recipe);
  state.stall = usedFactIds.some((id) => chain.has(id)) ? 0 : (state.stall ?? 0) + 1;
  const lines = recipe.nudges ?? [];
  if (state.stall < after || !lines.length) return undefined;
  const line = lines[(state.nudges ?? 0) % lines.length]!;
  state.nudges = (state.nudges ?? 0) + 1;
  state.stall = 0;
  return line;
}

/**
 * Ring Uncle Michael (the hall phone, from the Godot edition). He passes on the next of the note's nudges, the
 * same lines Grandma says when the player is stuck (they share a counter, so no hint comes twice). Free, but only
 * RULES.phoneCalls times a visit, and not once the hints run out.
 */
export function callMichael(state: RunState, recipe: Recipe): { hint: string } | { none: true } {
  const lines = recipe.nudges ?? [];
  const given = state.nudges ?? 0;
  if ((state.calls ?? 0) >= RULES.phoneCalls || given >= lines.length) return { none: true };
  state.calls = (state.calls ?? 0) + 1;
  state.nudges = given + 1;
  return { hint: lines[given]! };
}

export function checkGuess(state: RunState, recipe: Recipe, guess: string, now = new Date()): boolean {
  const g = guess.trim();
  state.guesses.push(g);
  if (g === recipe.password) {
    state.status = "solved";
    state.endedAt = now.toISOString();
    return true;
  }
  state.attemptsLeft -= 1;
  if (state.attemptsLeft <= 0) {
    state.status = "failed";
    state.endedAt = now.toISOString();
  }
  return false;
}

export function parFor(recipe: Recipe): number {
  return recipe.par ?? RULES.defaultPar[recipe.difficulty];
}

/** Stars (game design §3.5): 3 = at or under par with no naps, 2 = within 2x par, 1 = solved. */
export function stars(state: RunState, recipe: Recipe): number {
  if (state.status !== "solved") return 0;
  const par = parFor(recipe);
  const base = state.questionCount <= par ? 3 : state.questionCount <= par * 2 ? 2 : 1;
  return Math.max(1, base - state.naps); // each nap costs a star (game design §3.3)
}
