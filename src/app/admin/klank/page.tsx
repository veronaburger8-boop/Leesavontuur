import Link from "next/link";
import { Message } from "@/components/message";
import { requireStaff } from "@/lib/auth";
import { clipLabel, sightClip, soundClipId, wordClip } from "@/lib/klank/admin";
import { clipPath, imagePath } from "@/lib/klank/clips";
import { uploadedPath } from "@/lib/klank/payload";
import { addKlankSightWord, ignoreKlankUnknown, saveKlankWord, setKlankItemStatus, uploadKlankPicture, uploadKlankRecording } from "./actions";

export const metadata = { title: "Klankavontuur" };

type Tab = "words" | "sight" | "sounds" | "phrases" | "unknown";
const TABS: [Tab, string][] = [
  ["words", "Words"],
  ["sight", "Sight words"],
  ["sounds", "Letter sounds"],
  ["phrases", "Instructions & sentences"],
  ["unknown", "Unknown words"],
];
interface Media {
  kind: "audio" | "image";
  path: string;
  clip_id: string | null;
  version: number;
  uploaded_at: string | null;
}
interface Item {
  id: number;
  word?: string;
  sound?: string;
  chunks?: string[];
  image?: string | null;
  status: string;
  review_note?: string | null;
}

const ERRORS: Record<string, string> = {
  word: "Use lower-case letters only (Afrikaans letters like ê and ë are fine).",
  chunks: "Write the sound pieces with dashes between them, for example s-k-aa-p (at most 12 pieces).",
  spelling: "The sound pieces must spell the word exactly, for example skaap = s-k-aa-p.",
  exists: "That word is already on this list.",
  nofile: "Choose a file first.",
  bigaudio: "The recording is too big (at most 2 MB). Short recordings of a few seconds are best.",
  audiotype: "That file isn't an MP3 or M4A recording. On an iPhone, Voice Memos makes M4A files you can upload.",
  image: "That file isn't a picture we can use (JPG, PNG or WebP, at most 4 MB).",
  failed: "Something went wrong. Please try again.",
};

export default async function KlankAdminPage({ searchParams }: PageProps<"/admin/klank">) {
  const { supabase } = await requireStaff();
  const sp = await searchParams;
  const tab: Tab = TABS.some(([t]) => t === sp.tab) ? (sp.tab as Tab) : "words";
  const lang = sp.lang === "en" ? "en" : "af";
  const level = sp.level === "2" ? 2 : 1;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";

  const [{ data: media }, { data: words }, { data: sight }, { data: sounds }, { data: unknown }] = await Promise.all([
    supabase.from("klank_media").select("kind, path, clip_id, version, uploaded_at").or(`language.eq.${lang},kind.eq.image`).limit(5000),
    supabase.from("klank_words").select("id, word, chunks, image, status, review_note").eq("language", lang).eq("level", level).order("sort").order("word"),
    supabase.from("klank_sight_words").select("id, word, status, review_note").eq("language", lang).eq("level", level).order("sort"),
    supabase.from("klank_sounds").select("id, sound, status").eq("language", lang).eq("level", level).order("sort"),
    supabase.from("klank_unknown_words").select("language, level, word, times, last_seen, status").order("times", { ascending: false }).limit(300),
  ]);
  const files = (media ?? []) as Media[];
  const audio = new Map(files.filter((m) => m.kind === "audio" && m.clip_id).map((m) => [m.clip_id!, m]));
  const images = new Map(files.filter((m) => m.kind === "image").map((m) => [m.path.replace(/^images\//, ""), m]));
  const audioSrc = (id: string) => {
    const m = audio.get(id);
    return m ? (m.uploaded_at ? uploadedPath(m.path, m.version) : clipPath(id)) : null;
  };
  const imageSrc = (name: string | null | undefined) => {
    const m = name ? images.get(name) : undefined;
    return m ? (m.uploaded_at ? uploadedPath(m.path, m.version) : imagePath(name!)) : null;
  };
  const unknownNew = ((unknown ?? []) as { language: string; level: number; word: string; times: number; last_seen: string; status: string }[]).filter((u) => u.status === "new");
  const link = (p: Record<string, string>) => `/admin/klank?${new URLSearchParams({ tab, lang, level: String(level), ...p })}`;
  const errorText = typeof sp.error === "string" ? ERRORS[sp.error] ?? ERRORS.failed : null;
  // Hidden fields that bring every form back to this view.
  const ctx = (
    <>
      <input type="hidden" name="tab" value={tab} />
      <input type="hidden" name="language" value={lang} />
      <input type="hidden" name="level" value={level} />
      {q && <input type="hidden" name="q" value={q} />}
    </>
  );

  const recording = (clip: string, kind: string, text: string, anchor: string) => {
    const src = audioSrc(clip);
    return (
      <div className="klank-rec">
        {src ? <audio controls preload="none" src={src} /> : <span className="badge in_review">No recording</span>}
        <form action={uploadKlankRecording} className="row">
          {ctx}
          <input type="hidden" name="kind" value={kind} />
          <input type="hidden" name="text" value={text} />
          <input type="hidden" name="clip" value={clip} />
          <input type="hidden" name="anchor" value={anchor} />
          <input type="file" name="file" accept=".mp3,.m4a,audio/mpeg,audio/mp4,audio/x-m4a" required aria-label={`Recording for ${text || clipLabel(clip)}`} />
          <button className="small" type="submit">
            {src ? "Replace recording" : "Upload recording"}
          </button>
        </form>
      </div>
    );
  };
  const statusToggle = (table: string, item: Item, anchor: string) => (
    <form action={setKlankItemStatus}>
      {ctx}
      <input type="hidden" name="table" value={table} />
      <input type="hidden" name="id" value={item.id} />
      <input type="hidden" name="anchor" value={anchor} />
      <input type="hidden" name="status" value={item.status === "published" ? "draft" : "published"} />
      <span className={`badge ${item.status === "published" ? "published" : "draft"}`}>{item.status === "published" ? "Published" : "Hidden (draft)"}</span>{" "}
      <button className="small" type="submit">
        {item.status === "published" ? "Hide" : "Publish"}
      </button>
    </form>
  );

  const wordList = (words ?? []) as Item[];
  const missingRec = wordList.filter((w) => !audio.has(wordClip(lang, w.word!))).length;
  const missingPic = wordList.filter((w) => !imageSrc(w.image)).length;

  return (
    <>
      <section className="panel">
        <h1>Klankavontuur</h1>
        <p className="sub">
          Word lists, recordings and pictures for the games. Children only ever see <strong>published</strong> items. A word needs a picture to appear in the
          games, and a recording so children can hear it. New uploads show in the games straight away.
        </p>
        <nav className="row" aria-label="Klankavontuur admin">
          {TABS.map(([t, label]) => (
            <Link key={t} className={`button small${t === tab ? " primary" : ""}`} href={`/admin/klank?${new URLSearchParams({ tab: t, lang, level: String(level) })}`}>
              {label}
              {t === "unknown" && unknownNew.length ? ` (${unknownNew.length})` : ""}
            </Link>
          ))}
        </nav>
        {tab !== "unknown" && (
          <p className="row" style={{ marginTop: 12 }}>
            <Link className={`button small${lang === "af" ? " primary" : ""}`} href={link({ lang: "af" })}>
              Afrikaans
            </Link>
            <Link className={`button small${lang === "en" ? " primary" : ""}`} href={link({ lang: "en" })}>
              English
            </Link>
            {tab !== "phrases" && (
              <>
                <span style={{ width: 16 }} />
                <Link className={`button small${level === 1 ? " primary" : ""}`} href={link({ level: "1" })}>
                  Level 1
                </Link>
                <Link className={`button small${level === 2 ? " primary" : ""}`} href={link({ level: "2" })}>
                  Level 2
                </Link>
              </>
            )}
          </p>
        )}
        <Message kind="error">{errorText && `${errorText}${typeof sp.bad === "string" && sp.bad ? ` (${sp.bad})` : ""}`}</Message>
        <Message kind="ok">{sp.saved ? (sp.saved === "1" ? "Saved." : `Saved: ${sp.saved}`) : null}</Message>
      </section>

      {tab === "words" && (
        <section className="panel">
          <h2>
            Words – {lang === "af" ? "Afrikaans" : "English"}, level {level}
          </h2>
          <p className="sub">
            {wordList.length} words · {missingPic} without a picture · {missingRec} without a recording. Sound pieces are what the games use as tiles and train
            carriages: one piece per sound, for example s-k-aa-p.
          </p>
          <div className="table-wrap">
            <table className="klank-admin">
              <thead>
                <tr>
                  <th>Picture</th>
                  <th>Word and sound pieces</th>
                  <th>Recording</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {wordList.map((w) => {
                  const pic = imageSrc(w.image);
                  return (
                    <tr key={w.id} id={`w${w.id}`}>
                      <td>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {pic ? <img src={pic} alt="" width={72} height={72} /> : <span className="badge in_review">No picture</span>}
                        <form action={uploadKlankPicture}>
                          {ctx}
                          <input type="hidden" name="id" value={w.id} />
                          <input type="file" name="file" accept="image/*" required aria-label={`Picture for ${w.word}`} />
                          <button className="small" type="submit">
                            {pic ? "Replace picture" : "Upload picture"}
                          </button>
                        </form>
                      </td>
                      <td>
                        <form action={saveKlankWord} className="klank-word">
                          {ctx}
                          <input type="hidden" name="id" value={w.id} />
                          <input type="hidden" name="status" value={w.status} />
                          <input name="word" defaultValue={w.word} aria-label="Word" maxLength={40} required />
                          <input name="chunks" defaultValue={w.chunks!.join("-")} aria-label="Sound pieces" maxLength={80} required />
                          <button className="small" type="submit">
                            Save
                          </button>
                        </form>
                        {w.review_note && <p className="hint">{w.review_note}</p>}
                      </td>
                      <td>{recording(wordClip(lang, w.word!), "word", w.word!, `w${w.id}`)}</td>
                      <td>{statusToggle("words", w, `w${w.id}`)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <h3 id="add">Add a word</h3>
          <form action={saveKlankWord} className="row">
            {ctx}
            <input type="hidden" name="status" value="draft" />
            <input name="word" placeholder="word, e.g. skaap" aria-label="New word" maxLength={40} required />
            <input name="chunks" placeholder="sound pieces, e.g. s-k-aa-p" aria-label="Sound pieces of the new word" maxLength={80} required />
            <button className="primary small" type="submit">
              Add word
            </button>
          </form>
          <p className="hint">New words start hidden. Add a picture and a recording, then click Publish.</p>
        </section>
      )}

      {tab === "sight" && (
        <section className="panel" id="sight">
          <h2>
            Sight words – {lang === "af" ? "Afrikaans" : "English"}, level {level}
          </h2>
          <div className="table-wrap">
            <table className="klank-admin">
              <tbody>
                {((sight ?? []) as Item[]).map((s) => (
                  <tr key={s.id} id={`s${s.id}`}>
                    <td style={{ fontSize: 22 }}>{s.word}</td>
                    <td>{recording(sightClip(lang, s.word!), "sight", s.word!, `s${s.id}`)}</td>
                    <td>{statusToggle("sight", s, `s${s.id}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Add a sight word</h3>
          <form action={addKlankSightWord} className="row">
            {ctx}
            <input type="hidden" name="status" value="draft" />
            <input name="word" placeholder="e.g. die" aria-label="New sight word" maxLength={40} required />
            <button className="primary small" type="submit">
              Add sight word
            </button>
          </form>
          <p className="hint">New sight words start hidden. Add a recording, then click Publish.</p>
        </section>
      )}

      {tab === "sounds" && (
        <section className="panel">
          <h2>
            Letter sounds – {lang === "af" ? "Afrikaans" : "English"}, level {level}
          </h2>
          <div className="table-wrap">
            <table className="klank-admin">
              <tbody>
                {((sounds ?? []) as Item[]).map((s) => (
                  <tr key={s.id} id={`n${s.id}`}>
                    <td style={{ fontSize: 26 }}>{s.sound}</td>
                    <td>{recording(soundClipId(lang, s.sound!), "sound", s.sound!, `n${s.id}`)}</td>
                    <td>{statusToggle("sounds", s, `n${s.id}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "phrases" && (
        <section className="panel">
          <h2>Instructions and sentences – {lang === "af" ? "Afrikaans" : "English"}</h2>
          <p className="sub">The spoken instructions, sentences and praise. Search for a few words to find one, then replace its recording.</p>
          <form className="row" action="/admin/klank">
            <input type="hidden" name="tab" value="phrases" />
            <input type="hidden" name="lang" value={lang} />
            <input name="q" defaultValue={q} placeholder="e.g. tik op" aria-label="Search" />
            <button className="small" type="submit">
              Search
            </button>
          </form>
          <div className="table-wrap">
            <table className="klank-admin">
              <tbody>
                {[...audio.keys()]
                  .filter((id) => id.startsWith(`${lang}-phr-`) && (!q || clipLabel(id).includes(q)))
                  .sort()
                  .slice(0, 60)
                  .map((id, i) => (
                    <tr key={id} id={`p${i}`}>
                      <td>{clipLabel(id)}</td>
                      <td>{recording(id, "phrase", "", `p${i}`)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <p className="hint">Shows at most 60 at a time: search to narrow it down.</p>
        </section>
      )}

      {tab === "unknown" && (
        <section className="panel">
          <h2>Unknown words</h2>
          <p className="sub">
            Words children built in &quot;Beat the Clock&quot; that aren&apos;t on the word list, with how often they came up. Nothing about the children is
            kept. Add real words to the list (they start hidden, until they have a picture and recording), or ignore them.
          </p>
          {unknownNew.length ? (
            <div className="table-wrap">
              <table className="klank-admin">
                <thead>
                  <tr>
                    <th>Word</th>
                    <th>Times</th>
                    <th>Add to the word list</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {unknownNew.map((u) => (
                    <tr key={`${u.language}${u.level}${u.word}`}>
                      <td style={{ fontSize: 22 }}>
                        {u.word}{" "}
                        <span className="hint">
                          ({u.language === "af" ? "Afrikaans" : "English"}, level {u.level})
                        </span>
                      </td>
                      <td>{u.times}</td>
                      <td>
                        <form action={saveKlankWord} className="row">
                          <input type="hidden" name="tab" value="unknown" />
                          <input type="hidden" name="language" value={u.language} />
                          <input type="hidden" name="level" value={u.level} />
                          <input type="hidden" name="status" value="draft" />
                          <input type="hidden" name="fromUnknown" value="1" />
                          <input type="hidden" name="unknownWord" value={u.word} />
                          <input type="hidden" name="word" value={u.word} />
                          <input name="chunks" defaultValue={[...u.word].join("-")} aria-label={`Sound pieces of ${u.word}`} maxLength={80} required />
                          <button className="small primary" type="submit">
                            Add
                          </button>
                        </form>
                      </td>
                      <td>
                        <form action={ignoreKlankUnknown}>
                          <input type="hidden" name="tab" value="unknown" />
                          <input type="hidden" name="language" value={u.language} />
                          <input type="hidden" name="level" value={u.level} />
                          <input type="hidden" name="word" value={u.word} />
                          <button className="small" type="submit">
                            Ignore
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No new unknown words yet.</p>
          )}
          <p className="hint">Check the sound pieces before adding: for example &quot;skaap&quot; is s-k-aa-p, not s-k-a-a-p.</p>
        </section>
      )}
    </>
  );
}
