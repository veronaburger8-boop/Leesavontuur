import "@/components/klank/klank.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireParent, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankChildren, klankSessions, maxKlankLevel, pctsAt, type KlankSessionRow } from "@/lib/klank/children";
import type { KlankLang } from "@/lib/klank/clips";
import { klankHref } from "@/lib/klank/load";
import { minutes, starsFor, suggestLevelUp } from "@/lib/klank/progress";
import { klankText } from "@/lib/klank/text";
import { MAX_CHILDREN } from "@/app/parent/data";
import { addKlankChild, answerLevelUp, setKlankLevel } from "../actions";

export const metadata = { title: "Vir ouers" };

const LANGS: KlankLang[] = ["af", "en"];

/** Klankavontuur's parent page: levels per child and language, level-up suggestions and the session reports. */
export default async function KlankParents({ searchParams }: PageProps<"/ka/ouers">) {
  const href = await klankHref("/ouers");
  const { supabase, profile } = await requireParent(href);
  // Until the launch (billing, step 4) only staff use Klankavontuur.
  if (!isStaff(profile)) redirect(await klankHref("/"));
  const [sp, locale, children, max, { data: games }] = await Promise.all([
    searchParams,
    getLocale(),
    klankChildren(supabase),
    maxKlankLevel(supabase),
    supabase.from("klank_games").select("id, icon, name").eq("status", "published"),
  ]);
  const t = klankText[locale];
  const sessionsOf = await Promise.all(children.map((c) => klankSessions(supabase, c.id)));
  const gameName = (id: string) => {
    const g = (games ?? []).find((x) => x.id === id);
    return g ? `${g.icon} ${(g.name as Record<string, string>)[locale]}` : id;
  };
  const date = (s: string) =>
    new Date(s).toLocaleString(locale === "af" ? "af-ZA" : "en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Johannesburg" });
  const error = typeof sp.error === "string" ? sp.error : null;

  const report = (sessions: KlankSessionRow[]) => {
    const last = sessions[0];
    if (!last) return <p className="sub">{t.noSessions}</p>;
    const earlier = sessions.find((s, i) => i > 0 && s.language === last.language && s.level === last.level);
    return (
      <>
        <h3>{t.latest(t.languages[last.language], last.level)}</h3>
        <p className="sub">{date(last.finished_at)}</p>
        <p>{earlier ? t.compare(earlier.pct, last.pct) : t.firstSession(last.pct)}</p>
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>{t.game}</th>
                <th>{t.firstTry}</th>
                <th>{t.time}</th>
                <th>{t.stars}</th>
              </tr>
            </thead>
            <tbody>
              {last.games.map((g, i) => (
                <tr key={i}>
                  <td>{gameName(g.id)}</td>
                  <td>
                    {g.first} / {g.rounds} ({g.rounds ? Math.round((g.first / g.rounds) * 100) : 100}%)
                  </td>
                  <td>{minutes(g.secs)}</td>
                  <td aria-label={`${starsFor(g.first, g.rounds)} / 3`}>{"⭐".repeat(starsFor(g.first, g.rounds))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <h3>{t.practise}</h3>
        {last.practise.length ? (
          <>
            <div className="wall missed">
              {last.practise.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <p className="sub">{t.practiseNote}</p>
          </>
        ) : (
          <p>{t.practiseNone}</p>
        )}
        {sessions.length > 1 && (
          <details>
            <summary>{t.earlier}</summary>
            <ul className="sesslist">
              {sessions.slice(1, 15).map((s) => (
                <li key={s.id}>
                  <span>{date(s.finished_at)}</span>
                  <span>
                    {t.languages[s.language]}, {t.level.toLowerCase()} {s.level}
                  </span>
                  <b>{s.pct}%</b>
                  <span>{minutes(s.seconds)}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </>
    );
  };

  return (
    <div className="klank-app">
      <header>
        <h1 className="brand">Klankavontuur</h1>
        <Link className="button small primary" href={await klankHref("/speel")}>
          {t.play}
        </Link>
      </header>
      <main>
        <div className="hero">
          <h2>{t.parentsTitle}</h2>
          <p>{t.parentsIntro}</p>
        </div>
        {sp.saved && <p className="notice ok">{t.saved}</p>}
        {sp.added && <p className="notice ok">{t.added}</p>}
        {error === "1" && <p className="notice bad">{t.failed}</p>}

        {children.map((c, ci) => {
          const sessions = sessionsOf[ci];
          return (
            <section className="panel" key={c.id} style={{ marginBottom: 18 }}>
              <h2 style={{ fontFamily: "var(--display)", margin: 0 }}>{c.name}</h2>
              {LANGS.map((lang) => (
                <div key={lang}>
                  <form action={setKlankLevel} className="prow">
                    <input type="hidden" name="learner" value={c.id} />
                    <input type="hidden" name="language" value={lang} />
                    <label htmlFor={`lv-${c.id}-${lang}`}>
                      <b>{t.languages[lang]}</b>: {t.level}
                    </label>
                    <select id={`lv-${c.id}-${lang}`} name="level" defaultValue={c.levels[lang]}>
                      {Array.from({ length: max }, (_, i) => i + 1).map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                    <button className="small" type="submit">
                      {t.save}
                    </button>
                  </form>
                  {suggestLevelUp(pctsAt(sessions, lang, c.levels[lang]), c.snoozed[lang], c.levels[lang], max) && (
                    <form action={answerLevelUp} className="notice info">
                      <input type="hidden" name="learner" value={c.id} />
                      <input type="hidden" name="language" value={lang} />
                      <input type="hidden" name="level" value={c.levels[lang]} />
                      <p style={{ margin: "0 0 10px" }}>{t.levelUp(c.name, t.languages[lang])}</p>
                      <div className="prow">
                        <button className="primary small" type="submit" name="answer" value="yes">
                          {t.yesUp}
                        </button>
                        <button className="small" type="submit" name="answer" value="no">
                          {t.notYet}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              ))}
              {report(sessions)}
            </section>
          );
        })}

        {children.length < MAX_CHILDREN && (
          <section className="panel" id="add">
            <h2 style={{ fontFamily: "var(--display)", margin: 0 }}>{t.addChild}</h2>
            {error === "limit" && <p className="notice bad">{t.limit}</p>}
            {error === "consent" && <p className="notice bad">{t.needConsent}</p>}
            {error === "name" && <p className="notice bad">{t.needName}</p>}
            <form action={addKlankChild}>
              <div className="field">
                <label htmlFor="kname">{t.childName}</label>
                <input id="kname" name="name" type="text" maxLength={40} required autoComplete="off" />
              </div>
              <label className="check">
                <input type="checkbox" name="consent" value="yes" required />
                <span>
                  {t.consent} <Link href="/privacy">→</Link>
                </span>
              </label>
              <button className="primary" type="submit">
                {t.add}
              </button>
            </form>
          </section>
        )}

        <p className="center" style={{ marginTop: 24 }}>
          <a href="https://www.leesavontuur.co.za/parent">{t.leesParents}</a>
        </p>
      </main>
    </div>
  );
}
