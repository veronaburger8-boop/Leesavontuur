"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireStaff } from "@/lib/auth";
import { CLIP_ID, audioType, checkWord, parseChunks, pictureName, sightClip, soundClipId, wordClip } from "@/lib/klank/admin";
import { shrink } from "@/lib/pictures/store";

const str = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.trim() : "");
const lang = (v: FormDataEntryValue | null) => (v === "en" ? "en" : "af");
const level = (v: FormDataEntryValue | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 9 ? n : 1;
};
const status = (v: FormDataEntryValue | null) => (v === "draft" ? "draft" : "published");
const MAX_AUDIO = 2 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;

/** Back to the page the form was on, with a message. */
function back(formData: FormData, msg: Record<string, string>, anchor = ""): never {
  const q = new URLSearchParams({
    tab: str(formData.get("tab")) || "words",
    lang: lang(formData.get("language")),
    level: String(level(formData.get("level"))),
    ...msg,
  });
  const search = str(formData.get("q"));
  if (search) q.set("q", search);
  revalidatePath("/admin/klank");
  redirect(`/admin/klank?${q}${anchor ? `#${anchor}` : ""}`);
}

/** Saves an uploaded recording or picture in the database, replacing the earlier one (a new version, so phones fetch it again). */
async function keepFile(
  supabase: SupabaseClient,
  row: { path: string; kind: "audio" | "image"; language: string | null; clip_id: string | null },
  bytes: Buffer,
  mime: string,
): Promise<boolean> {
  const { data: old } = await supabase.from("klank_media").select("version").eq("path", row.path).maybeSingle<{ version: number }>();
  const { error } = await supabase.from("klank_media").upsert({
    ...row,
    bytes: bytes.length,
    data: bytes.toString("base64"),
    mime,
    version: (old?.version ?? 0) + 1,
    uploaded_at: new Date().toISOString(),
    status: "published",
  });
  return !error;
}

/** Adds a word to a list, or changes one (its spelling, sound pieces or status). */
export async function saveKlankWord(formData: FormData) {
  const { supabase } = await requireStaff();
  const id = Number(str(formData.get("id")));
  const word = str(formData.get("word")).toLowerCase();
  const chunks = parseChunks(str(formData.get("chunks")));
  const problem = checkWord(word, chunks);
  if (problem) back(formData, { error: problem, bad: word }, id ? `w${id}` : "add");
  const row = { language: lang(formData.get("language")), level: level(formData.get("level")), word, chunks, status: status(formData.get("status")) };
  const { data, error } = id
    ? await supabase.from("klank_words").update({ word, chunks, status: row.status, review_note: null }).eq("id", id).select("id").single()
    : await supabase.from("klank_words").insert(row).select("id").single();
  if (error || !data) back(formData, { error: /duplicate|unique/i.test(error?.message ?? "") ? "exists" : "failed", bad: word }, id ? `w${id}` : "add");
  // Added from the "unknown words" list: mark it as done there.
  if (formData.get("fromUnknown") === "1")
    await supabase.from("klank_unknown_words").update({ status: "added" }).match({ language: row.language, level: row.level, word: str(formData.get("unknownWord")) || word });
  back(formData, { saved: word }, `w${data.id}`);
}

/** Adds a sight word. */
export async function addKlankSightWord(formData: FormData) {
  const { supabase } = await requireStaff();
  const word = str(formData.get("word")).toLowerCase();
  if (!/^[a-zàáâäèéêëìíîïòóôöùúûü' -]{1,40}$/.test(word)) back(formData, { error: "word", bad: word }, "sight");
  const { error } = await supabase
    .from("klank_sight_words")
    .insert({ language: lang(formData.get("language")), level: level(formData.get("level")), word, status: status(formData.get("status")) });
  if (error) back(formData, { error: /duplicate|unique/i.test(error.message) ? "exists" : "failed", bad: word }, "sight");
  back(formData, { saved: word }, "sight");
}

/** Shows or hides a word, sight word or letter sound (children only see published ones). */
export async function setKlankItemStatus(formData: FormData) {
  const { supabase } = await requireStaff();
  const table = { words: "klank_words", sight: "klank_sight_words", sounds: "klank_sounds" }[str(formData.get("table"))];
  const id = Number(str(formData.get("id")));
  if (!table || !id) back(formData, { error: "failed" });
  const { error } = await supabase.from(table).update({ status: status(formData.get("status")) }).eq("id", id);
  if (error) back(formData, { error: "failed" });
  back(formData, { saved: "1" }, str(formData.get("anchor")));
}

/** Uploads a recording (MP3, or M4A such as an iPhone voice memo) for a word, sight word, sound or instruction. */
export async function uploadKlankRecording(formData: FormData) {
  const { supabase } = await requireStaff();
  const l = lang(formData.get("language"));
  const kind = str(formData.get("kind"));
  const text = str(formData.get("text"));
  const clip = kind === "word" ? wordClip(l, text) : kind === "sight" ? sightClip(l, text) : kind === "sound" ? soundClipId(l, text) : str(formData.get("clip"));
  const anchor = str(formData.get("anchor"));
  if (!CLIP_ID.test(clip) || !clip.startsWith(l + "-")) back(formData, { error: "failed" }, anchor);
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) back(formData, { error: "nofile" }, anchor);
  if (file.size > MAX_AUDIO) back(formData, { error: "bigaudio" }, anchor);
  const bytes = Buffer.from(await file.arrayBuffer());
  const mime = audioType(bytes);
  if (!mime) back(formData, { error: "audiotype" }, anchor);
  if (!(await keepFile(supabase, { path: `audio/${l}/${clip}.mp3`, kind: "audio", language: l, clip_id: clip }, bytes, mime))) back(formData, { error: "failed" }, anchor);
  back(formData, { saved: text || clip }, anchor);
}

/** Uploads a picture for a word (made small for phones, as WebP). */
export async function uploadKlankPicture(formData: FormData) {
  const { supabase } = await requireStaff();
  const id = Number(str(formData.get("id")));
  const anchor = `w${id}`;
  const { data: word } = await supabase.from("klank_words").select("word, image").eq("id", id).maybeSingle<{ word: string; image: string | null }>();
  if (!word) back(formData, { error: "failed" });
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) back(formData, { error: "nofile" }, anchor);
  if (file.size > MAX_IMAGE || !file.type.startsWith("image/")) back(formData, { error: "image" }, anchor);
  let small: Buffer;
  try {
    small = await shrink(Buffer.from(await file.arrayBuffer()));
  } catch {
    back(formData, { error: "image" }, anchor);
  }
  // Keep the word's own picture name (so the games' rounds that name it still find it); a new word gets one.
  const name = word.image && /\.webp$/.test(word.image) ? word.image : pictureName(word.word);
  if (!(await keepFile(supabase, { path: `images/${name}`, kind: "image", language: null, clip_id: null }, small, "image/webp"))) back(formData, { error: "failed" }, anchor);
  if (word.image !== name) await supabase.from("klank_words").update({ image: name }).eq("id", id);
  back(formData, { saved: word.word }, anchor);
}

/** Leaves a word from the "unknown words" list off the word list. */
export async function ignoreKlankUnknown(formData: FormData) {
  const { supabase } = await requireStaff();
  await supabase
    .from("klank_unknown_words")
    .update({ status: "ignored" })
    .match({ language: lang(formData.get("language")), level: level(formData.get("level")), word: str(formData.get("word")) });
  back(formData, { saved: "1" });
}
