/**
 * Rosie's memoir (docs/14 P9, phase 4): across visits the player collects the memories she has told them, "23 of 47
 * heard". It gives chatting about anything a reason and shows off what the AI is for. The server says which memories a
 * reply told, as opaque keys, so the client can count them without learning the world's fact ids.
 */
import type { Fact, GrandmaWorld } from "./world.ts";
import { hashString } from "./text.ts";

/** Memories that count: not a note line's pointer, and not the Wi-Fi meta memory. */
export function memoirFacts(world: GrandmaWorld): Fact[] {
  return world.facts.filter((f) => !(f.tags ?? []).some((t) => t === "pointer" || t === "meta"));
}

/** A memory's key in the memoir: stable for this world and fact, says nothing about which fact it is. */
export function memoryKey(world: Pick<GrandmaWorld, "id">, factId: string): string {
  return `m${hashString(`${world.id}:${factId}`).toString(36)}`;
}

/** The memoir keys of the memories a reply told (pointer and meta memories don't count). */
export function memoryKeys(world: GrandmaWorld, factIds: readonly string[]): string[] {
  const counted = new Set(memoirFacts(world).map((f) => f.id));
  return [...new Set(factIds.filter((id) => counted.has(id)))].map((id) => memoryKey(world, id));
}
