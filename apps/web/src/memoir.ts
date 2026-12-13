/**
 * Rosie's memoir, kept in this browser (docs/14 P9): every memory she has told you, across visits, with the line she
 * told it in. The server sends opaque keys (engine memoir.ts), so this counts memories without knowing the puzzles.
 */
import { storage } from "./storage.ts";

const KEY = "gwp-memoir";

/** Per Grandma (by name): how many memories she has in all, and the line each heard memory was told in. */
export type Memoir = Record<string, { total: number; lines: Record<string, string> }>;

export function readMemoir(store = storage): Memoir {
  try {
    const m = JSON.parse(store.getItem(KEY) ?? "{}") as unknown;
    return m && typeof m === "object" && !Array.isArray(m) ? (m as Memoir) : {};
  } catch {
    return {};
  }
}

/** Keep the memories a reply told. Returns how many were new. A memory keeps the first line it was told in. */
export function remember(grandma: string, total: number, keys: readonly string[], line: string, store = storage): number {
  const m = readMemoir(store);
  const book = (m[grandma] ??= { total, lines: {} });
  if (total > 0) book.total = total;
  let added = 0;
  for (const k of keys) {
    if (book.lines[k] !== undefined) continue;
    book.lines[k] = line;
    added++;
  }
  if (added) store.setItem(KEY, JSON.stringify(m));
  return added;
}

/** What the notebook and the title show: how many heard, of how many, and her lines (newest first, each once). */
export function memoirOf(grandma: string, store = storage): { heard: number; total: number; lines: string[] } {
  const book = readMemoir(store)[grandma];
  if (!book) return { heard: 0, total: 0, lines: [] };
  const keys = Object.keys(book.lines);
  return { heard: keys.length, total: Math.max(book.total, keys.length), lines: [...new Set(Object.values(book.lines))].reverse() };
}

/** Whether a Grandma's name is written the way a page in this language writes it (奶奶 in Chinese, Rosie in English). */
export const speaksLang = (name: string, lang: string) => /\p{Script=Han}/u.test(name) === (lang === "zh-CN");

/**
 * The Grandma whose memoir has the most in it, for the title screen (undefined before any is heard). With a
 * language, only the Grandmas a visit in it can reach: the Chinese title shows 奶奶's memoir, not Rosie's.
 */
export function fullestMemoir(store = storage, lang?: string): { name: string; heard: number; total: number } | undefined {
  let best: { name: string; heard: number; total: number } | undefined;
  for (const name of Object.keys(readMemoir(store))) {
    if (lang && !speaksLang(name, lang)) continue;
    const m = memoirOf(name, store);
    if (m.heard && (!best || m.heard > best.heard)) best = { name, heard: m.heard, total: m.total };
  }
  return best;
}
