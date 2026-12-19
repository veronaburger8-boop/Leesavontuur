// Checks for the Klankavontuur admin tools: word lists, recordings and pictures.

import { type KlankLang, slug } from "./clips";

/** "k-a-t", "k a t" or "k,a,t" → ["k", "a", "t"] (lower case, at most 12 pieces). */
export function parseChunks(input: string): string[] {
  return input
    .toLowerCase()
    .split(/[\s,\-–·]+/)
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 13);
}

/** A word and its sound pieces are usable when the pieces spell the word exactly. Returns an error key, or null. */
export function checkWord(word: string, chunks: string[]): "word" | "chunks" | "spelling" | null {
  if (!/^[a-zàáâäèéêëìíîïòóôöùúûü'-]{1,40}$/.test(word)) return "word";
  if (chunks.length < 1 || chunks.length > 12 || chunks.some((c) => c.length > 8)) return "chunks";
  if (chunks.join("") !== word) return "spelling";
  return null;
}

/** The names recordings have (as the prototype names them). */
export const wordClip = (lang: KlankLang, word: string) => `${lang}-wrd-${slug(word)}`;
export const sightClip = (lang: KlankLang, word: string) => `${lang}-sig-${slug(word)}`;
export const soundClipId = (lang: KlankLang, sound: string) => `${lang}-snd-${slug(sound)}`;
export const CLIP_ID = /^(af|en)-(snd|wrd|sig|phr)-[a-z0-9_]{1,80}$/;

/** The picture file name for a word. */
export const pictureName = (word: string) => `${slug(word).replace(/_/g, "-")}.webp`;

/** A recording's kind from its first bytes: MP3 or M4A (as iPhone voice memos are), or null. */
export function audioType(bytes: Uint8Array): "audio/mpeg" | "audio/mp4" | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) return "audio/mpeg"; // "ID3"
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) return "audio/mpeg"; // MP3 frame
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return "audio/mp4"; // "ftyp"
  return null;
}

/** A recording id shown as words: "af-phr-tik_op_elke_wa" → "tik op elke wa". */
export const clipLabel = (id: string) => id.slice(7).replace(/_/g, " ");
