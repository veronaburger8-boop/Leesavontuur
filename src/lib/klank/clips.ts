// Names of Klankavontuur recordings, exactly as the approved prototype names
// them (content/klankavontuur/prototype, slug() and clipId()):
// {lang}-{type}-{slug}, type snd (letter/chunk sound), wrd (word), sig (sight
// word) or phr (instruction, sentence or praise). No computer voice is ever
// used: when a clip is missing, the game stays silent.

export type KlankLang = "af" | "en";
export type ClipType = "snd" | "wrd" | "sig" | "phr";

/** The prototype's slug(): lower case, accents removed, anything else becomes "_", at most 80 characters. */
export function slug(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_|_$/g, "")
      .slice(0, 80) || "x"
  );
}

/** Sounds that borrow another sound's recording (English "ll" in "shell" uses "l"). */
const SOUND_ALIAS: Record<string, string> = { ll: "l" };

/** The recording of a letter sound or chunk, or null when there is none. */
export function soundClip(lang: KlankLang, sound: string, has: (id: string) => boolean): string | null {
  const id = `${lang}-snd-${slug(sound)}`;
  if (has(id)) return id;
  const alias = SOUND_ALIAS[sound];
  if (alias && has(`${lang}-snd-${slug(alias)}`)) return `${lang}-snd-${slug(alias)}`;
  return null;
}

/**
 * The recording for a word, sight word or phrase, or null. As in the prototype,
 * a trailing "…" is ignored (the sound or word clip follows it), and the types
 * are tried in the order word, sight word, phrase.
 */
export function textClip(lang: KlankLang, text: string, has: (id: string) => boolean): string | null {
  const s = slug(text.replace(/…$/, ""));
  for (const type of ["wrd", "sig", "phr"] as const) {
    const id = `${lang}-${type}-${s}`;
    if (has(id)) return id;
  }
  return null;
}

/**
 * How a sentence is read aloud: its own recording when there is one, otherwise
 * word by word. Returns the clips in order, and the words that have no clip.
 */
export function sentenceClips(lang: KlankLang, sentence: string, has: (id: string) => boolean): { clips: string[]; missing: string[] } {
  const whole = textClip(lang, sentence, has);
  if (whole) return { clips: [whole], missing: [] };
  const clips: string[] = [];
  const missing: string[] = [];
  for (const w of sentence.replace(/[.,!?]/g, "").split(" ")) {
    if (!w) continue;
    const id = textClip(lang, w, has);
    if (id) clips.push(id);
    else missing.push(w);
  }
  return { clips, missing };
}

/** The file of a recording, as served with the website. */
export const clipPath = (id: string) => `/klank/audio/${id.slice(0, 2)}/${id}.mp3`;

/** The file of a picture named in the content as "cat.webp" or "[cat.webp]". */
export const imagePath = (name: string) => `/klank/images/${name.replace(/^\[|\]$/g, "")}`;

/** All picture names used in a piece of content, e.g. "[uil.webp][boom.webp]" → ["uil.webp", "boom.webp"]. */
export function imagesIn(value: unknown): string[] {
  const found: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") for (const m of v.matchAll(/\[([a-z0-9_-]+\.(?:webp|png|jpg))\]/g)) found.push(m[1]);
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(value);
  return found;
}
