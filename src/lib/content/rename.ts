// Changes a character's name everywhere in a draft lesson: the passage, the
// questions and their options, word-card examples, grammar and vocabulary.
// Only whole names with the same capitals are changed ("Sipho" but not "sipho"
// inside another word), so ordinary words stay as they are.

/** A name as the owner may type it: letters (also ê, ë …), spaces, hyphens and apostrophes. */
export const NAME = /^[\p{L}][\p{L}' -]{0,39}$/u;

function pattern(from: string): RegExp {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "gu");
}

/** Replaces the name in one piece of text; returns the new text and how many times it was changed. */
export function renameInText(text: string, from: string, to: string): { text: string; count: number } {
  let count = 0;
  const out = text.replace(pattern(from), () => {
    count++;
    return to;
  });
  return { text: out, count };
}

/** Replaces the name in every piece of text inside a lesson's data (keeping its shape). */
export function renameDeep<T>(value: T, from: string, to: string): { value: T; count: number } {
  let count = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const r = renameInText(v, from, to);
      count += r.count;
      return r.text;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const out = walk(value) as T;
  return { value: out, count };
}

/** How many times the name appears in a lesson's data. */
export const countName = (value: unknown, name: string) => renameDeep(value, name, name).count;
