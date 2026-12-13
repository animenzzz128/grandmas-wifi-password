/**
 * A Grandma's voice bank (docs/17): her fixed lines recorded once, in her own voice, shipped with the game in
 * /voice/<grandma>/ (tools/design-nainai-voice.py bank). Playing them costs nothing, every visit.
 * A reply the model words fresh isn't in the bank: it stays on screen as text, and she makes one short sound in its
 * mood ("哎哟……", "嗯？"), so she still sounds like herself without paying to speak every new sentence.
 */
export interface VoiceBank {
  /** Exact line text → clip file. */
  lines: Record<string, string>;
  /** Mood → short sounds that carry a feeling and no facts. */
  moods: Record<string, string[]>;
}

const loaded = new Map<string, Promise<VoiceBank | null>>();

/** The bank for a Grandma, or null when she has none (fetched once per page). */
export function loadBank(grandma: string, doFetch: typeof fetch = fetch): Promise<VoiceBank | null> {
  let p = loaded.get(grandma);
  if (!p) {
    p = doFetch(`/voice/${encodeURIComponent(grandma)}/manifest.json`)
      .then(async (res) => {
        // A missing file can come back as the game's index page (a 200 with HTML), so check what arrived.
        if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
        const bank = (await res.json()) as Partial<VoiceBank>;
        return bank.lines && bank.moods ? (bank as VoiceBank) : null;
      })
      .catch(() => null);
    loaded.set(grandma, p);
  }
  return p;
}

/** Forget loaded banks (tests). */
export const resetBanks = () => loaded.clear();

/**
 * What to play for her new lines: each banked line as recorded, and for lines the bank doesn't have, one mood sound
 * (not one per line: two sighs in a row sound wrong). `salt` picks which sound, so it varies from turn to turn.
 * Returns clip URLs, or [] when there's nothing in the bank to play.
 */
export function bankPlan(bank: VoiceBank, grandma: string, lines: readonly string[], mood: string, salt: number): string[] {
  const url = (file: string) => `/voice/${encodeURIComponent(grandma)}/${file}`;
  const sounds = bank.moods[mood]?.length ? bank.moods[mood]! : (bank.moods.happy ?? []);
  const plan: string[] = [];
  let lastWasSound = false;
  for (const line of lines) {
    const file = bank.lines[line.trim()];
    if (file) {
      plan.push(url(file));
      lastWasSound = false;
    } else if (!lastWasSound && sounds.length) {
      plan.push(url(sounds[Math.abs(salt) % sounds.length]!));
      lastWasSound = true;
    }
  }
  return plan;
}

/** Whether every line is in the bank (then no paid voice is needed at all). */
export const allBanked = (bank: VoiceBank, lines: readonly string[]) => lines.every((l) => Boolean(bank.lines[l.trim()]));

const clips = new Map<string, Promise<ArrayBuffer | null>>();

/** A clip's bytes, fetched once per page (the browser's cache keeps them across visits). */
export function clipBytes(url: string, doFetch: typeof fetch = fetch): Promise<ArrayBuffer | null> {
  let p = clips.get(url);
  if (!p) {
    p = doFetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
    clips.set(url, p);
  }
  // decodeAudioData detaches the buffer it is given, so every play gets its own copy.
  return p.then((b) => (b ? b.slice(0) : null));
}
