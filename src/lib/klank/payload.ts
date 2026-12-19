// Turns the published Klankavontuur content (database rows) into the shapes
// the approved prototype's games use, so the games can run unchanged.

import type { KlankLang } from "./clips";

export interface GameRow {
  id: string;
  icon: string;
  name: Record<KlankLang, string>;
  skill: Record<KlankLang, string>;
  levels: number[];
  session_role: string;
  sort: number;
}
export interface WordRow {
  language: KlankLang;
  level: number;
  word: string;
  chunks: string[];
  image: string | null;
  sort: number;
}
export interface ListRow {
  language: KlankLang;
  level: number;
  sound?: string;
  word?: string;
  sort: number;
}
export interface RoundRow {
  language: KlankLang | null;
  level: number | null;
  game: string;
  kind: string;
  data: unknown;
  sort: number;
}
export interface UiRow {
  language: KlankLang;
  key: string;
  value: unknown;
}
export interface MediaRow {
  kind: "audio" | "image";
  path: string;
  clip_id: string | null;
  /** Set for recordings and pictures uploaded in the admin area (kept in the database). */
  version?: number;
  uploaded_at?: string | null;
}

/** [word, "[picture]", chunks], as the prototype's word pool. */
export type PoolWord = [string, string, string[]];
type PerLang<T> = Record<KlankLang, T>;

export interface KlankPayload {
  games: { id: string; icon: string; name: Record<KlankLang, string>; skill: Record<KlankLang, string>; levels: number[]; role: string }[];
  ui: PerLang<Record<string, unknown>>;
  words1: PerLang<PoolWord[]>;
  words2: PerLang<PoolWord[]>;
  sounds1: PerLang<string[]>;
  sounds2: PerLang<string[]>;
  sight1: PerLang<string[]>;
  sight2: PerLang<string[]>;
  /** Level 1 rounds per language, keyed as in the prototype (train, pot, det, …, rdObj, colours, bee2, bee3, clock). */
  data1: PerLang<Record<string, unknown>>;
  mon2: PerLang<unknown[]>;
  sb2: PerLang<unknown[]>;
  clock2: PerLang<unknown[]>;
  read2: PerLang<Record<string, unknown[]>>;
  stories1: unknown[];
  stories2: unknown[];
  gaps: PerLang<string[]>;
  /** Recording ids that exist (e.g. af-wrd-kat), and picture file names. */
  clips: string[];
  images: string[];
  /** Uploaded replacements: recording id or picture name → its address (with a version, so phones fetch a new upload). */
  files: Record<string, string>;
}

/** Where an uploaded recording or picture is served from. */
export const uploadedPath = (path: string, version: number) => `/api/klank-media/${path}?v=${version}`;

const LANGS: KlankLang[] = ["af", "en"];
const perLang = <T>(make: () => T): PerLang<T> => ({ af: make(), en: make() });
const bySort = <T extends { sort: number }>(a: T, b: T) => a.sort - b.sort;

/** Level 1 rounds that are a single object rather than a list (the prototype's rdObj, colours, bee2, bee3, clock). */
const L1_SINGLE: Record<string, string> = { "rd/objects": "rdObj", "rd/colours": "colours", "bee/memory": "bee2", "bee/spell": "bee3", "clock/set": "clock" };

export function buildPayload(rows: {
  games: GameRow[];
  words: WordRow[];
  sounds: ListRow[];
  sight: ListRow[];
  rounds: RoundRow[];
  ui: UiRow[];
  media: MediaRow[];
}): KlankPayload {
  const p: KlankPayload = {
    games: [...rows.games].sort(bySort).map((g) => ({ id: g.id, icon: g.icon, name: g.name, skill: g.skill, levels: g.levels, role: g.session_role })),
    ui: perLang(() => ({})),
    words1: perLang(() => []),
    words2: perLang(() => []),
    sounds1: perLang(() => []),
    sounds2: perLang(() => []),
    sight1: perLang(() => []),
    sight2: perLang(() => []),
    data1: perLang(() => ({})),
    mon2: perLang(() => []),
    sb2: perLang(() => []),
    clock2: perLang(() => []),
    read2: perLang(() => ({})),
    stories1: [],
    stories2: [],
    gaps: perLang(() => []),
    clips: rows.media.filter((m) => m.kind === "audio" && m.clip_id).map((m) => m.clip_id!),
    images: rows.media.filter((m) => m.kind === "image").map((m) => m.path.replace(/^images\//, "")),
    files: Object.fromEntries(
      rows.media
        .filter((m) => m.uploaded_at)
        .map((m) => [m.kind === "audio" ? m.clip_id! : m.path.replace(/^images\//, ""), uploadedPath(m.path, m.version ?? 1)]),
    ),
  };
  for (const u of rows.ui) p.ui[u.language][u.key] = u.value;
  for (const w of [...rows.words].sort(bySort)) {
    if (!w.image) continue;
    const list = w.level === 1 ? p.words1 : w.level === 2 ? p.words2 : null;
    list?.[w.language].push([w.word, `[${w.image}]`, w.chunks]);
  }
  for (const s of [...rows.sounds].sort(bySort)) (s.level === 1 ? p.sounds1 : p.sounds2)[s.language].push(s.sound!);
  for (const s of [...rows.sight].sort(bySort)) (s.level === 1 ? p.sight1 : p.sight2)[s.language].push(s.word!);

  for (const r of [...rows.rounds].sort(bySort)) {
    const key = `${r.game}/${r.kind}`;
    if (r.game === "story") (r.level === 2 ? p.stories2 : p.stories1).push(r.data);
    else if (r.game === "gap" && r.language) p.gaps[r.language].push(r.data as string);
    else if (!r.language) continue;
    else if (r.level === 1) {
      const d = p.data1[r.language];
      if (L1_SINGLE[key]) d[L1_SINGLE[key]] = r.data;
      else ((d[r.game] ??= []) as unknown[]).push(r.data);
    } else if (r.level === 2) {
      if (r.game === "mon") p.mon2[r.language].push(r.data);
      else if (r.game === "sb") p.sb2[r.language].push(r.data);
      else if (r.game === "clock") p.clock2[r.language].push(r.data);
      else if (r.game === "rd") (p.read2[r.language][r.kind] ??= []).push(r.data);
    }
  }
  for (const lang of LANGS) p.data1[lang].colours ??= [];
  return p;
}
