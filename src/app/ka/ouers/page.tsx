import "@/components/klank/klank.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireParent, isStaff } from "@/lib/auth";
import { cardProvider } from "@/lib/card-provider";
import { dueDate } from "@/lib/paid-until";
import { getMyAccess } from "@/lib/subscription";
import { getLocale } from "@/lib/i18n";
import { klankChildren, klankOpenFor, klankSessions, maxKlankLevel, pctsAt, type KlankSessionRow } from "@/lib/klank/children";
import type { KlankLang } from "@/lib/klank/clips";
import { klankHref } from "@/lib/klank/load";
import { minutes, starsFor, suggestLevelUp } from "@/lib/klank/progress";
import { klankText } from "@/lib/klank/text";
import { MAX_CHILDREN } from "@/app/parent/data";
import { logOut } from "@/app/actions";
import { addKlankChild, answerLevelUp, beginKlankCheckout, cancelKlankSubscription, moveToBothProducts, setKlankLevel } from "../actions";

export const metadata = { title: "Vir ouers" };

const LANGS: KlankLang[] = ["af", "en"];

/** Klankavontuur's parent page: levels per child and language, level-up suggestions and the session reports. */
export default async function KlankParents({ searchParams }: PageProps<"/ka/ouers">) {
  const href = await klankHref("/ouers");
  const { supabase, profile } = await requireParent(href);
  // Until the owner opens Klankavontuur only staff use it.
  if (!(await klankOpenFor(supabase, isStaff(profile)))) redirect(await klankHref("/"));
  const [sp, locale, children, max, { data: games }, access] = await Promise.all([
    searchParams,
    getLocale(),
    klankChildren(supabase),
    maxKlankLevel(supabase),
    supabase.from("klank_games").select("id, icon, name").eq("status", "published"),
    getMyAccess(supabase),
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
  const longDate = (d: Date) => d.toLocaleDateString(locale === "af" ? "af-ZA" : "en-ZA", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Johannesburg" });

  // The subscription (shared with Leesavontuur: one per family).
  const provider = cardProvider();
  const paidUp = access.paid_until !== null && new Date(access.paid_until) > new Date();
  const hasKlank = access.klank_access;
  const leesOnly = access.status === "active" && paidUp && access.product === "lees" && access.card;
  const canMove = leesOnly && access.paystack && provider.name === "Paystack";
  const canCancel = access.card && (access.status === "active" || access.status === "failed") && (access.product === "klank" || access.product === "bundle");
  const canSubscribe = provider.name === "Paystack" && !hasKlank && !leesOnly && !(access.status === "active" && paidUp && access.card);
  const productName = access.product ? t.products[access.product] : "";
  const payStatus = !access.billing_on
    ? t.payFree
    : access.status === "active" && paidUp && hasKlank
      ? t.payActive(productName, longDate(dueDate(access.paid_until!)))
      : access.status === "cancelled" && paidUp && hasKlank
        ? t.payCancelled(longDate(new Date(access.paid_until!)))
        : access.status === "failed"
          ? t.payFailed
          : access.status === "pending"
            ? t.payPending
            : leesOnly
              ? t.payLeesOnly
              : t.payNone;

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

        <section className="panel" id="pay" style={{ marginTop: 18 }}>
          <h2 style={{ fontFamily: "var(--display)", margin: 0 }}>{t.payTitle}</h2>
          {sp.paid && <p className="notice ok">{t.payThanks}</p>}
          {typeof sp.bundle === "string" && <p className="notice ok">{t.payBundleDone(longDate(new Date(sp.bundle)))}</p>}
          {sp.cancelled && <p className="notice ok">{t.payCancelled2}</p>}
          {error === "cancel" && <p className="notice bad">{t.payCancelFailed}</p>}
          {error === "card" && <p className="notice bad">{t.payCard}</p>}
          <p>{payStatus}</p>
          {access.billing_on && canMove && (
            <form action={moveToBothProducts}>
              <button className="primary" type="submit">
                {t.payAddKlank}
              </button>
            </form>
          )}
          {access.billing_on && canSubscribe && (
            <form action={beginKlankCheckout}>
              <p className="sub">{t.paySecure}</p>
              <div className="prow">
                <button className="primary big" type="submit" name="product" value="klank">
                  {t.payKlank}
                </button>
                <button className="big" type="submit" name="product" value="bundle">
                  {t.payBundle}
                </button>
              </div>
            </form>
          )}
          {canCancel && (
            <details style={{ marginTop: 12 }}>
              <summary>{t.payCancel}</summary>
              <p className="sub">{t.payCancelHint}</p>
              <form action={cancelKlankSubscription}>
                <label className="check">
                  <input type="checkbox" name="confirm" value="yes" required />
                  <span>{t.payCancelConfirm}</span>
                </label>
                <button type="submit">{t.payCancel}</button>
              </form>
            </details>
          )}
        </section>
        <p className="center" style={{ marginTop: 24 }}>
          <a href="https://www.leesavontuur.co.za/parent">{t.leesParents}</a>
        </p>
        <form action={logOut} className="center" style={{ marginTop: 12 }}>
          <button className="small" type="submit">
            {t.logOut}
          </button>
        </form>
      </main>
    </div>
  );
}
