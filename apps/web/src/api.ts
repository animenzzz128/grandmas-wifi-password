/** Thin client for the server API. Responses are checked against the shared zod contract. */
import { AskResponse, DailyInfo, GuessResponse, HealthResponse, ItemResponse, LookResponse, NotesResponse, PublicScene, ResumeResponse, RunView } from "@gwp/engine";
import type { z } from "zod";
import { grandmaFor, hasString, t, uiLang } from "./strings.ts";

/** Whose house a new visit goes to, and whose daily: the one who speaks the player's language. */
const grandmaId = grandmaFor(uiLang);

async function request<T extends z.ZodType>(schema: T, path: string, payload?: unknown): Promise<z.infer<T>> {
  let res: Response;
  try {
    res = await fetch(path, payload === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  } catch {
    throw new Error(t("error.network"));
  }
  const json: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const { error, code } = json as { error?: unknown; code?: unknown };
    throw new Error(errorMessage(res.status, error, code));
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    if (import.meta.env.DEV) console.warn(`unexpected response from ${path}`, parsed.error);
    throw new Error(t("error.server"));
  }
  return parsed.data;
}

/**
 * What to tell the player when a request fails. Our server's 4xx messages are written for players
 * ("Too many questions. Grandma needs a breather."), so they pass through; anything else (a proxy's
 * HTML page, a crash) becomes one plain sentence. A message with a code is shown in the player's own
 * language ("server.<code>" in data/i18n), so a Chinese page never shows the server's English.
 */
export function errorMessage(status: number, serverMessage: unknown, code?: unknown): string {
  if (status < 500 && typeof code === "string" && hasString(`server.${code}`)) return t(`server.${code}`);
  if (status < 500 && typeof serverMessage === "string" && serverMessage.trim() && serverMessage.length < 200) return serverMessage;
  return t("error.server");
}

export const api = {
  /**
   * A browser-only step of the play funnel (design plan E3): the event name and object only, never text.
   * Fire and forget: a lost event must never bother the player.
   */
  event: (runId: string, kind: "note" | "inspect" | "pin" | "notebook" | "share", objectId?: string) => {
    void fetch(`/api/runs/${runId}/event`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(objectId ? { kind, objectId } : { kind }) }).catch(() => undefined);
  },
  health: () => request(HealthResponse, "/api/health"),
  scene: (id: string) => request(PublicScene, `/api/scenes/${id}`),
  daily: () => request(DailyInfo, `/api/daily?lang=${uiLang}`),
  createRun: (difficulty: RunView["difficulty"], relaxed = false, after?: string) =>
    request(RunView, "/api/runs", { grandmaId, difficulty, relaxed, ...(after ? { after } : {}) }),
  /** A visit to one chosen sticky note (the title screen's note picker). */
  createRunFor: (recipeId: string, relaxed = false) => request(RunView, "/api/runs", { grandmaId, recipeId, relaxed }),
  notes: () => request(NotesResponse, `/api/notes?grandma=${grandmaId}`),
  /** A visit still in progress (after a reload). */
  resume: (runId: string) => request(ResumeResponse, `/api/runs/${runId}`),
  /** Look closely at an object: names on it may become topic cards. */
  look: (runId: string, objectId: string) => request(LookResponse, `/api/runs/${runId}/look`, { kind: "inspect", objectId }),
  createDaily: (relaxed = false) => request(RunView, "/api/runs", { daily: true, relaxed, lang: uiLang }),
  ask: (runId: string, text: string, voice?: { confidence: number }, topic?: { id: string; mode: "about" | "when" }) =>
    request(AskResponse, `/api/runs/${runId}/ask`, { text, ...(voice ? { voice } : {}), ...(topic ? { topic } : {}) }),
  show: (runId: string, objectId: string, text?: string) => request(AskResponse, `/api/runs/${runId}/show`, { objectId, text }),
  cookie: (runId: string) => request(ItemResponse, `/api/runs/${runId}/item`, { item: "cookie" }),
  glasses: (runId: string) => request(ItemResponse, `/api/runs/${runId}/item`, { item: "glasses" }),
  phone: (runId: string) => request(ItemResponse, `/api/runs/${runId}/item`, { item: "phone" }),
  guess: (runId: string, parts: string[]) => request(GuessResponse, `/api/runs/${runId}/guess`, { parts }),
  /** Grandma's lines as speech (MP3), or null if the server can't say them now (the caller falls back). */
  voice: async (runId: string, lines: string[], mood?: string): Promise<ArrayBuffer | null> => {
    try {
      const res = await fetch(`/api/runs/${runId}/voice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lines, mood }) });
      return res.ok ? await res.arrayBuffer() : null;
    } catch {
      return null;
    }
  },
};
