import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { buildPayload, type GameRow, type KlankPayload, type ListRow, type MediaRow, type RoundRow, type UiRow, type WordRow } from "./payload";
import { siteUrl } from "@/lib/site";
import { isKlankHost } from "./site";

/**
 * All published Klankavontuur content, ready for the games. The filter on
 * "published" is explicit, so staff trying it out see exactly what children see
 * (the database also hides unpublished rows from parents and children).
 */
export async function loadKlankPayload(supabase: SupabaseClient): Promise<KlankPayload> {
  const pub = <T>(table: string, columns: string) =>
    supabase
      .from(table)
      .select(columns)
      .eq("status", "published")
      .limit(5000)
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as T[];
      });
  const [games, words, sounds, sight, rounds, media, ui] = await Promise.all([
    pub<GameRow>("klank_games", "id, icon, name, skill, levels, session_role, sort"),
    pub<WordRow>("klank_words", "language, level, word, chunks, image, sort"),
    pub<ListRow>("klank_sounds", "language, level, sound, sort"),
    pub<ListRow>("klank_sight_words", "language, level, word, sort"),
    pub<RoundRow>("klank_rounds", "language, level, game, kind, data, sort"),
    // Before the admin-tools migration has run, the upload columns don't exist yet: fall back to the files that came with the website.
    Promise.resolve(pub<MediaRow>("klank_media", "kind, path, clip_id, version, uploaded_at")).catch(() => pub<MediaRow>("klank_media", "kind, path, clip_id")),
    supabase
      .from("klank_ui_text")
      .select("language, key, value")
      .then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as UiRow[];
      }),
  ]);
  return buildPayload({ games, words, sounds, sight, rounds, media, ui });
}

/** A Klankavontuur page's address: "/speel" on klankavontuur.co.za, "/ka/speel" elsewhere (for trying it out). */
export async function klankHref(path: string): Promise<string> {
  const onKlank = isKlankHost((await headers()).get("host"));
  if (onKlank) return path;
  return path === "/" ? "/ka" : `/ka${path}`;
}

/** A full address for a Klankavontuur page, for payment pages to send the parent back to. */
export async function klankUrl(path: string): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  if (isKlankHost(host)) return `https://${host.split(":")[0]}${path}`;
  return `${await siteUrl()}${await klankHref(path)}`;
}
