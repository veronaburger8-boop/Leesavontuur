import { requireStaff } from "@/lib/auth";
import { aiConfigured } from "@/lib/content/draft";
import { estimateCost } from "@/lib/content/draft-map";
import { draftWithAI, renameInDrafts } from "../actions";
import { countName } from "@/lib/content/rename";
import { DraftForm } from "./draft-form";

export const metadata = { title: "Draft with AI" };
// Writing lessons takes a few minutes.
export const maxDuration = 300;

const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");
const when = (s: string) => new Date(s).toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Johannesburg" });

export default async function DraftPage({ searchParams }: PageProps<"/admin/draft">) {
  const { supabase } = await requireStaff();
  const [sp, { data: topics }, { data: runs }, { data: drafts }] = await Promise.all([
    searchParams,
    supabase.from("topics").select("key, name_en").order("sort_order"),
    supabase.from("draft_runs").select("id, created_at, language, level, topic, requested, saved, input_tokens, output_tokens, error").order("id", { ascending: false }).limit(10),
    supabase.from("content_items").select("data").eq("status", "draft"),
  ]);
  // Names the old writing guide suggested, and how many drafts still use them.
  const oldNames = ["Sipho", "Lerato", "Aisha", "Thabo"]
    .map((name) => ({ name, drafts: (drafts ?? []).filter((d) => countName(d.data, name) > 0).length }))
    .filter((n) => n.drafts > 0);
  const configured = aiConfigured();
  return (
    <>
      <section className="panel">
        <h1>Draft with AI</h1>
        <p>
          Claude writes new lessons from the writing guide in the brief. They are saved as <span className="badge draft">Draft</span> only: nothing goes live until
          you have read it, fixed anything that needs fixing, and pressed Publish.
        </p>
        {!configured && (
          <div className="message info">
            <strong>Not set up yet (Nog nie opgestel nie).</strong> AI drafting needs an Anthropic account with credit and its API key saved in Vercel as{" "}
            <code>ANTHROPIC_API_KEY</code>. Everything else in the admin area works without it.
          </div>
        )}
        <DraftForm
          action={draftWithAI}
          topics={topics ?? []}
          configured={configured}
          defaults={{ topic: one(sp.topic), language: one(sp.language) === "en" ? "en" : "af", level: Number(one(sp.level)) || 1, count: Number(one(sp.count)) || 3 }}
        />
      </section>
      <section className="panel" id="rename">
        <h2>Change a name in lessons</h2>
        <p className="sub">
          Changes a name (or a word with a capital letter, like &quot;Oupa&quot;) everywhere in the lessons you choose: the title, passage, questions, answers
          and exercises. Type it exactly as it is written, with a capital letter. Only whole words are changed.
        </p>
        {oldNames.length > 0 && (
          <p>
            Drafts that still use these names:{" "}
            {oldNames.map((n, i) => (
              <span key={n.name}>
                {i > 0 && ", "}
                <strong>{n.name}</strong> ({n.drafts})
              </span>
            ))}
          </p>
        )}
        {sp.renamed && (
          <p className="message ok">
            {Number(sp.drafts) > 0
              ? `Changed "${one(sp.renamed)}" to "${one(sp.to)}" in ${one(sp.drafts)} ${sp.scope === "all" ? "lesson" : "draft"}${sp.drafts === "1" ? "" : "s"} (${one(sp.places)} places).`
              : `No lesson uses "${one(sp.renamed)}" (check the capital letter and spelling).`}
          </p>
        )}
        {sp.renameError && (
          <p className="message error">{sp.renameError === "name" ? "Type two different names, using letters only." : "Something went wrong. Please try again."}</p>
        )}
        <form action={renameInDrafts} className="row">
          <label>
            Old name <input name="from" required maxLength={40} placeholder="Lerato" />
          </label>
          <label>
            New name <input name="to" required maxLength={40} placeholder="Liezl" />
          </label>
          <label>
            Language{" "}
            <select name="language" defaultValue="">
              <option value="">Both</option>
              <option value="af">Afrikaans only</option>
              <option value="en">English only</option>
            </select>
          </label>
          <label className="check">
            <input type="checkbox" name="published" value="yes" />
            <span>Also change published lessons and lessons in review (not only drafts)</span>
          </label>
          <button className="primary" type="submit">
            Change
          </button>
        </form>
        <p className="sub">Tip: give each old name a different new name, and check a draft or two afterwards.</p>
      </section>
      {(runs ?? []).length > 0 && (
        <section className="panel">
          <h2>Recent runs</h2>
          <ul>
            {(runs ?? []).map((r) => (
              <li key={r.id}>
                {when(r.created_at)} · {r.language === "af" ? "Afrikaans" : "English"} Level {r.level} · {r.topic} · {r.saved} of {r.requested} saved · about US$
                {estimateCost(r.input_tokens, r.output_tokens).toFixed(2)}
                {r.error ? ` · ${r.error}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
