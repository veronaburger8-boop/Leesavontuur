// Klankavontuur import: reads the owner's data files (content/klankavontuur/data)
// exactly as written, checks them against the recordings and pictures in
// public/klank, and writes
//   - supabase/migrations/20261201080100_klankavontuur_data.sql (the content rows)
//   - content/klankavontuur/import-report.md (what to check, for the owner)
//
// Nothing is rewritten. Items with a problem are imported as "in_review" with a
// note, so children don't see them until the owner has checked them.
//
// Run with: npm run klank:import

import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { imagesIn, type KlankLang, sentenceClips, soundClip, textClip } from "../src/lib/klank/clips";

const root = join(__dirname, "..");
const dataDir = join(root, "content/klankavontuur/data");
const read = <T>(name: string): T => JSON.parse(readFileSync(join(dataDir, name), "utf8"));
const LANGS: KlankLang[] = ["af", "en"];
const LANG_NAME = { af: "Afrikaans", en: "English" } as const;

// ------------------------------------------------------------------ media on disk

const audioFiles = new Map<string, number>(); // clip id -> bytes
for (const lang of LANGS)
  for (const f of readdirSync(join(root, "public/klank/audio", lang)))
    if (f.endsWith(".mp3")) audioFiles.set(f.slice(0, -4), statSync(join(root, "public/klank/audio", lang, f)).size);
const imageFiles = new Map<string, number>();
for (const f of readdirSync(join(root, "public/klank/images"))) imageFiles.set(f, statSync(join(root, "public/klank/images", f)).size);
const hasClip = (id: string) => audioFiles.has(id);
const usedClips = new Set<string>();
const usedImages = new Set<string>();
const markClip = (id: string | null) => (id && usedClips.add(id), id);

// ------------------------------------------------------------------ problems

type Severity = "check" | "info";
interface Problem {
  severity: Severity;
  where: string;
  text: string;
}
const problems: Problem[] = [];
/** Records a problem; "check" problems put the item in review. Returns the note for the item. */
function problem(list: string[], severity: Severity, where: string, text: string) {
  problems.push({ severity, where, text });
  if (severity === "check") list.push(text);
}
const checkImages = (notes: string[], where: string, value: unknown) => {
  for (const img of imagesIn(value)) {
    usedImages.add(img);
    if (!imageFiles.has(img)) problem(notes, "check", where, `Picture **${img}** is not in the images folder.`);
  }
};

// ------------------------------------------------------------------ rules from the handover

const VOWELS = new Set(["a", "e", "i", "o", "u"]);
/** Level 1: one short vowel between two single consonants (handover section 4). */
const isCvc = (chunks: string[]) =>
  chunks.length === 3 && chunks.every((c) => c.length === 1) && !VOWELS.has(chunks[0]) && VOWELS.has(chunks[1]) && !VOWELS.has(chunks[2]);
const isCvcWord = (w: string) => isCvc([...w.toLowerCase()]);

/** Words the owner corrected (handover section 11): flagged wherever they appear. */
const BANNED: Record<KlankLang, Record<string, string>> = {
  af: {
    weldoen: "Use *Welgedaan*, not *Weldoen*.",
    wae: "The plural of *wa* is *waens*.",
    rat: "Afrikaans uses *rot*, not *rat*.",
    at: "*at* is not an Afrikaans word.",
    staart: "*staart* is not Afrikaans (it is *stert*) and was removed.",
    biet: "Beetroot is *beet*, not *biet*.",
    meer: "*meer* was removed (its picture looked like a dam).",
  },
  en: { mum: "SA English uses *mom*, not *mum*." },
};
const tokens = (s: string) =>
  s
    .replace(/[.,!?;:“”"()]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
function checkWords(notes: string[], lang: KlankLang, where: string, text: string) {
  for (const t of tokens(text)) {
    const why = BANNED[lang][t.toLowerCase()];
    if (why) problem(notes, "check", where, `“${t}”: ${why}`);
  }
  // In sentences, Mamma/Pappa (Mom/Dad) are names and take capitals; the sight-word lists themselves are lower case.
  const names = lang === "af" ? /\b(mamma|pappa)\b/ : /\b(mom|dad)\b/;
  if (/\s/.test(text.trim()) && names.test(text))
    problem(notes, "check", where, lang === "af" ? "*Mamma* and *Pappa* are written with capitals, as names." : "*Mom* and *Dad* are written with capitals, as names.");
}

// ------------------------------------------------------------------ rows

const rows = {
  levels: [] as string[],
  games: [] as string[],
  sounds: [] as string[],
  words: [] as string[],
  sight: [] as string[],
  rounds: [] as string[],
  ui: [] as string[],
  media: [] as string[],
};
const counts: Record<string, number> = {};
const count = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
const q = (s: string | null | undefined) => (s === null || s === undefined ? "null" : `'${s.replace(/'/g, "''")}'`);
const qj = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;
const qa = (a: string[]) => `array[${a.map(q).join(", ")}]::text[]`;
const status = (notes: string[]) => (notes.length ? "'in_review'" : "'published'");
const note = (notes: string[]) => (notes.length ? q(notes.join(" ").slice(0, 1000)) : "null");

// Levels
for (const lang of LANGS)
  for (const level of [1, 2]) rows.levels.push(`(${q(lang)}, ${level}, ${q(`${lang === "af" ? "Vlak" : "Level"} ${level}`)}, 'published')`);

// Games
interface GamesFile {
  games: { id: string; icon: string; name: Record<string, string>; skill: Record<string, string> }[];
  level2_games: string[];
  session_warmup: string;
  session_main_pool: string[];
  session_finish_pool: string[];
}
const gamesFile = read<GamesFile>("games.json");
const gameIds = new Set(gamesFile.games.map((g) => g.id));
gamesFile.games.forEach((g, i) => {
  const main = gamesFile.session_main_pool.includes(g.id);
  const finish = gamesFile.session_finish_pool.includes(g.id);
  const role = g.id === gamesFile.session_warmup ? "warmup" : main && finish ? "main_finish" : main ? "main" : finish ? "finish" : "menu";
  const levels = gamesFile.level2_games.includes(g.id) ? "'{1,2}'" : "'{1}'";
  rows.games.push(`(${q(g.id)}, ${q(g.icon)}, ${qj(g.name)}, ${qj(g.skill)}, ${levels}, ${q(role)}, ${i}, 'published')`);
  count("games");
});

// Sounds
const soundsByLevel: Record<number, Record<KlankLang, string[]>> = {
  1: read("level1_sounds.json"),
  2: read("level2_sounds.json"),
};
for (const level of [1, 2])
  for (const lang of LANGS)
    soundsByLevel[level][lang].forEach((s, i) => {
      const notes: string[] = [];
      const where = `${LANG_NAME[lang]} Level ${level} sound “${s}”`;
      if (!markClip(soundClip(lang, s, hasClip))) problem(notes, "check", where, `No recording of the sound (expected **${lang}-snd-${s}.mp3**).`);
      rows.sounds.push(`(${q(lang)}, ${level}, ${q(s)}, ${i}, ${status(notes)})`);
      count(`sounds ${lang} ${level}`);
    });

// Sight words
const sightByLevel: Record<number, Record<KlankLang, string[]>> = {
  1: read("level1_sight_words.json"),
  2: read("level2_sight_words.json"),
};
for (const level of [1, 2])
  for (const lang of LANGS)
    sightByLevel[level][lang].forEach((w, i) => {
      const notes: string[] = [];
      const where = `${LANG_NAME[lang]} Level ${level} sight word “${w}”`;
      if (!markClip(textClip(lang, w, hasClip))) problem(notes, "check", where, "No recording of this sight word.");
      checkWords(notes, lang, where, w);
      rows.sight.push(`(${q(lang)}, ${level}, ${q(w)}, ${i}, ${status(notes)}, ${note(notes)})`);
      count(`sight ${lang} ${level}`);
    });
const sightSet = (lang: KlankLang, level: number) => new Set(sightByLevel[level][lang].map((w) => w.toLowerCase()));

// Words
interface Word {
  word: string;
  chunks: string[];
  image: string;
}
const wordsByLevel: Record<number, Record<KlankLang, Word[]>> = {
  1: read("level1_words.json"),
  2: read("level2_words.json"),
};
const knownWords = { af: new Set<string>(), en: new Set<string>() };
for (const level of [1, 2])
  for (const lang of LANGS) {
    const seen = new Set<string>();
    wordsByLevel[level][lang].forEach((w, i) => {
      const notes: string[] = [];
      const where = `${LANG_NAME[lang]} Level ${level} word “${w.word}”`;
      knownWords[lang].add(w.word.toLowerCase());
      if (seen.has(w.word)) problem(notes, "check", where, "This word appears twice in the list.");
      seen.add(w.word);
      if (w.chunks.join("") !== w.word) problem(notes, "check", where, `The chunks ${w.chunks.join("-")} don't spell the word.`);
      if (level === 1 && !isCvc(w.chunks)) problem(notes, "check", where, `Level 1 should only have CVC words (one short vowel between two single consonants); this one is ${w.chunks.join("-")}.`);
      usedImages.add(w.image);
      if (!imageFiles.has(w.image)) problem(notes, "check", where, `Picture **${w.image}** is not in the images folder.`);
      if (!markClip(textClip(lang, w.word, hasClip))) problem(notes, "check", where, "No recording of the word.");
      for (const c of w.chunks)
        if (!markClip(soundClip(lang, c, hasClip))) problem(notes, "check", where, `No recording of the sound “${c}”.`);
      checkWords(notes, lang, where, w.word);
      rows.words.push(`(${q(lang)}, ${level}, ${q(w.word)}, ${qa(w.chunks)}, ${q(w.image)}, ${i}, ${status(notes)}, ${note(notes)})`);
      count(`words ${lang} ${level}`);
    });
  }

// Rounds
function round(opts: { lang: KlankLang | null; level: number | null; game: string; kind: string; data: unknown; sort: number; source: string; texts?: string[]; words?: string[]; sounds?: string[]; l1Sentences?: string[] }) {
  const notes: string[] = [];
  const { lang, level, game, kind, data, sort, source } = opts;
  const where = `${lang ? LANG_NAME[lang] + " " : ""}${level ? `Level ${level} ` : ""}${game} ${kind} #${sort + 1} (${source})`;
  if (!gameIds.has(game)) problem(notes, "check", where, `Unknown game “${game}”.`);
  checkImages(notes, where, data);
  if (lang) {
    for (const w of opts.words ?? []) if (!markClip(textClip(lang, w, hasClip))) problem(notes, "info", where, `No recording of “${w}”: it will be silent.`);
    for (const s of opts.sounds ?? []) if (!markClip(soundClip(lang, s, hasClip))) problem(notes, "check", where, `No recording of the sound “${s}”.`);
    for (const t of opts.texts ?? []) {
      checkWords(notes, lang, where, t);
      const { clips, missing } = sentenceClips(lang, t, hasClip);
      clips.forEach((c) => usedClips.add(c));
      if (missing.length) problem(notes, "info", where, `“${t}” has no recording of its own, and no recording of ${missing.map((m) => `“${m}”`).join(", ")}: those words will be silent when it is read aloud.`);
    }
    for (const t of opts.l1Sentences ?? []) {
      const sight = sightSet(lang, 1);
      const bad = tokens(t).filter((w) => !sight.has(w.toLowerCase()) && !isCvcWord(w));
      if (bad.length) problem(notes, "check", where, `Level 1 sentences may only use CVC words and Level 1 sight words: ${bad.map((b) => `“${b}”`).join(", ")} ${bad.length === 1 ? "is" : "are"} neither.`);
    }
  }
  rows.rounds.push(`(${q(lang)}, ${level ?? "null"}, ${q(game)}, ${q(kind)}, ${qj(data)}, ${sort}, ${status(notes)}, ${note(notes)}, ${q(source)})`);
  count(`rounds ${game}`);
}

// Level 1 fixed rounds: the same keys the prototype uses.
type Any = Record<string, unknown> & { [k: string]: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const fixed1 = read<Record<KlankLang, Any>>("level1_fixed_rounds.json");
const L1_MAP: Record<string, [string, string]> = {
  train: ["train", "round"],
  pot: ["pot", "round"],
  det: ["det", "round"],
  puz: ["puz", "round"],
  mon: ["mon", "round"],
  rd: ["rd", "round"],
  rdObj: ["rd", "objects"],
  colours: ["rd", "colours"],
  sb: ["sb", "round"],
  bee2: ["bee", "memory"],
  bee3: ["bee", "spell"],
  clock: ["clock", "set"],
};
for (const lang of LANGS)
  for (const [key, value] of Object.entries(fixed1[lang])) {
    const map = L1_MAP[key];
    const source = `level1_fixed_rounds.json ${lang}.${key}`;
    if (!map) {
      problems.push({ severity: "check", where: source, text: `Not imported: the key “${key}” is not one the games know.` });
      continue;
    }
    const [game, kind] = map;
    const items: Any[] = Array.isArray(value) && kind === "round" ? value : [value];
    items.forEach((r, i) => {
      const words: string[] = [];
      const sounds: string[] = [];
      const texts: string[] = [];
      const l1: string[] = [];
      if (game === "train") words.push(r.w, ...r.o.map((o: string[]) => o[0])), sounds.push(...r.s);
      if (game === "pot") words.push(...r.o.map((o: string[]) => o[0])), sounds.push(...r.s);
      if (game === "puz") sounds.push(...r.p, ...(r.x ?? []));
      if (game === "mon") texts.push(r.q), words.push(...r.it.map((o: [string]) => o[0]));
      if (game === "rd" && kind === "round") texts.push(r.tx), l1.push(r.tx);
      if (game === "sb") texts.push(r.s), l1.push(r.s);
      if (game === "bee" && kind === "spell") words.push(r.w);
      if (game === "det") words.push(...(r.w ? [r.w] : []), ...(r.items ?? []));
      if (game === "clock") words.push(...r.words);
      round({ lang, level: 1, game, kind, data: r, sort: i, source: `${source}[${i}]`, words, sounds, texts, l1Sentences: l1 });
    });
  }

// Level 2 rounds
const mon2 = read<Record<KlankLang, Any[]>>("level2_sound_monster.json");
const rd2 = read<Record<KlankLang, Record<string, Any[]>>>("level2_read_and_do.json");
const sb2 = read<Record<KlankLang, Any[]>>("level2_sentence_builder.json");
const clock2 = read<Record<KlankLang, Any[]>>("level2_beat_the_clock.json");
for (const lang of LANGS) {
  mon2[lang].forEach((r, i) =>
    round({ lang, level: 2, game: "mon", kind: "round", data: r, sort: i, source: `level2_sound_monster.json ${lang}[${i}]`, texts: [r.q], words: r.it.map((o: [string]) => o[0]) }),
  );
  for (const [kind, list] of Object.entries(rd2[lang]))
    list.forEach((r, i) => round({ lang, level: 2, game: "rd", kind, data: r, sort: i, source: `level2_read_and_do.json ${lang}.${kind}[${i}]`, texts: [r.tx] }));
  sb2[lang].forEach((r, i) => round({ lang, level: 2, game: "sb", kind: "round", data: r, sort: i, source: `level2_sentence_builder.json ${lang}[${i}]`, texts: [r.s] }));
  clock2[lang].forEach((r, i) => round({ lang, level: 2, game: "clock", kind: "set", data: r, sort: i, source: `level2_beat_the_clock.json ${lang}[${i}]`, sounds: r.tiles, words: r.words }));
}

// Stories (pictures only, for both languages) and the Missing Word sentences (for both levels).
read<string[][]>("level1_stories.json").forEach((s, i) => round({ lang: null, level: 1, game: "story", kind: "round", data: s, sort: i, source: `level1_stories.json[${i}]` }));
read<string[][]>("level2_stories.json").forEach((s, i) => round({ lang: null, level: 2, game: "story", kind: "round", data: s, sort: i, source: `level2_stories.json[${i}]` }));
const gaps = read<Record<KlankLang, string[]>>("missing_word_templates.json");
for (const lang of LANGS)
  gaps[lang].forEach((t, i) => round({ lang, level: null, game: "gap", kind: "template", data: t, sort: i, source: `missing_word_templates.json ${lang}[${i}]`, texts: [t.replace("___", "")] }));

// Screen text
const ui = read<Record<KlankLang, Record<string, unknown>>>("ui_text.json");
const silentUi: Record<KlankLang, string[]> = { af: [], en: [] };
for (const lang of LANGS)
  for (const [key, value] of Object.entries(ui[lang])) {
    rows.ui.push(`(${q(lang)}, ${q(key)}, ${qj(value)})`);
    const notes: string[] = [];
    for (const s of Array.isArray(value) ? value : [value])
      if (typeof s === "string") {
        checkWords(notes, lang, `${LANG_NAME[lang]} screen text “${key}”`, s);
        const id = textClip(lang, s.replace(/\{\d\}/g, "").trim(), hasClip);
        if (id) usedClips.add(id);
        else silentUi[lang].push(key);
      }
  }

// Media
for (const [id, bytes] of audioFiles) rows.media.push(`(${q(`audio/${id.slice(0, 2)}/${id}.mp3`)}, 'audio', ${q(id.slice(0, 2))}, ${q(id)}, ${bytes})`);
for (const [name, bytes] of imageFiles) rows.media.push(`(${q(`images/${name}`)}, 'image', null, null, ${bytes})`);
// Clips the games say by type rather than by content (instructions, praise …) are counted as used in the report only.
for (const id of audioFiles.keys()) if (/-phr-/.test(id)) usedClips.add(id);

// ------------------------------------------------------------------ SQL

const sql: string[] = [];
const s = (x = "") => sql.push(x);
s("-- Klankavontuur content, made by scripts/import-klank.ts from content/klankavontuur/data.");
s("-- Do not edit by hand: change the data files and run `npm run klank:import` again.");
s("-- Running it again replaces the imported content (statuses go back to what the check decides).");
s();
s("begin;");
s();
s("insert into public.klank_levels (language, level, name, status) values");
s(rows.levels.join(",\n") + "\non conflict (language, level) do update set name = excluded.name, status = excluded.status;");
s();
s("insert into public.klank_games (id, icon, name, skill, levels, session_role, sort, status) values");
s(rows.games.join(",\n") + "\non conflict (id) do update set icon = excluded.icon, name = excluded.name, skill = excluded.skill, levels = excluded.levels, session_role = excluded.session_role, sort = excluded.sort, status = excluded.status;");
s();
s("delete from public.klank_sounds; delete from public.klank_words; delete from public.klank_sight_words; delete from public.klank_rounds; delete from public.klank_ui_text;");
s();
s("insert into public.klank_sounds (language, level, sound, sort, status) values");
s(rows.sounds.join(",\n") + ";");
s();
s("insert into public.klank_sight_words (language, level, word, sort, status, review_note) values");
s(rows.sight.join(",\n") + ";");
s();
s("insert into public.klank_words (language, level, word, chunks, image, sort, status, review_note) values");
s(rows.words.join(",\n") + ";");
s();
s("insert into public.klank_rounds (language, level, game, kind, data, sort, status, review_note, source) values");
s(rows.rounds.join(",\n") + ";");
s();
s("insert into public.klank_ui_text (language, key, value) values");
s(rows.ui.join(",\n") + ";");
s();
s("insert into public.klank_media (path, kind, language, clip_id, bytes) values");
s(rows.media.join(",\n") + "\non conflict (path) do update set bytes = excluded.bytes;");
s();
s("commit;");
writeFileSync(join(root, "supabase/migrations/20261201080100_klankavontuur_data.sql"), sql.join("\n") + "\n", "utf8");

// ------------------------------------------------------------------ report

const out: string[] = [];
const p = (x = "") => out.push(x);
const checks = problems.filter((x) => x.severity === "check");
const infos = problems.filter((x) => x.severity === "info");
const inReview = [...rows.sounds, ...rows.sight, ...rows.words, ...rows.rounds].filter((r) => r.includes("'in_review'")).length;

p("# Klankavontuur import report");
p();
p("Written automatically by `npm run klank:import` from the files in `content/klankavontuur/data`. Nothing was rewritten.");
p(`Items under **Please check** were imported as **In review** (${inReview} in all), so children won't see them until you approve them. Everything else was imported as **Published**.`);
p();
p("## Summary");
p();
p("| | Afrikaans L1 | Afrikaans L2 | English L1 | English L2 |");
p("| --- | --- | --- | --- | --- |");
for (const [label, key] of [
  ["Sounds", "sounds"],
  ["Words", "words"],
  ["Sight words", "sight"],
] as const)
  p(`| ${label} | ${counts[`${key} af 1`] ?? 0} | ${counts[`${key} af 2`] ?? 0} | ${counts[`${key} en 1`] ?? 0} | ${counts[`${key} en 2`] ?? 0} |`);
p();
p(`Games: ${counts.games}. Rounds and other game content: ${rows.rounds.length} (${Object.entries(counts)
  .filter(([k]) => k.startsWith("rounds "))
  .map(([k, v]) => `${k.slice(7)} ${v}`)
  .join(", ")}).`);
p(`Recordings: ${audioFiles.size} (${[...audioFiles.keys()].filter((k) => k.startsWith("af")).length} Afrikaans, ${[...audioFiles.keys()].filter((k) => k.startsWith("en")).length} English). Pictures: ${imageFiles.size}. Screen texts: ${rows.ui.length}.`);
p();
p("## Please check");
p();
if (!checks.length) p("Nothing: every word, sound and round passed the checks. ✅");
else {
  p("| Where | What to check |");
  p("| --- | --- |");
  for (const c of checks) p(`| ${c.where} | ${c.text.replace(/\|/g, "\\|")} |`);
}
p();
p("## Good to know (not blocking)");
p();
p("These don't stop anything from being published. As agreed, the games stay silent where there is no recording (no computer voice).");
p();
if (infos.length) {
  p("| Where | Note |");
  p("| --- | --- |");
  for (const c of infos) p(`| ${c.where} | ${c.text.replace(/\|/g, "\\|")} |`);
  p();
}
for (const lang of LANGS)
  if (silentUi[lang].length) p(`- ${LANG_NAME[lang]} screen texts without a recording of their own (shown as text only): ${[...new Set(silentUi[lang])].map((k) => `\`${k}\``).join(", ")}.`);
const unusedImages = [...imageFiles.keys()].filter((n) => !usedImages.has(n)).sort();
p(`- Pictures not used by any word or round yet: ${unusedImages.length ? `${unusedImages.join(", ")} (nothing is removed)` : "none, every picture is used"}.`);
const unusedClips = [...audioFiles.keys()].filter((n) => !usedClips.has(n)).sort();
p(`- Recordings not linked to a word, sound or sentence in the data files (${unusedClips.length}): ${unusedClips.join(", ") || "none"}. They are kept; games may still use them.`);
p("- In Word Detective, the look-alike words beside the right one (such as *dis* or *then*) are only read, never heard, so a missing recording there doesn't matter.");
writeFileSync(join(root, "content/klankavontuur/import-report.md"), out.join("\n") + "\n", "utf8");

console.log(`Klankavontuur: ${rows.words.length} words, ${rows.sounds.length} sounds, ${rows.sight.length} sight words, ${rows.rounds.length} rounds, ${rows.media.length} media.`);
console.log(`${checks.length} to check (${inReview} items in review), ${infos.length} notes. Report: content/klankavontuur/import-report.md`);
