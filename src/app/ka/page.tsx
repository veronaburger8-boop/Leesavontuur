import Link from "next/link";
import "@/components/klank/klank.css";
import { getSession, isStaff } from "@/lib/auth";
import { getLocale } from "@/lib/i18n";
import { klankHref } from "@/lib/klank/load";

const text = {
  af: {
    tag: "Speel met klanke, letters en woorde",
    soon: "Klankavontuur kom binnekort: speletjies wat jong kinders hul klanke leer, in Afrikaans en Engels, as voorbereiding vir Leesavontuur.",
    play: "Speel",
    logIn: "Teken in",
    lees: "Ken jou kind al die klanke? Gaan na Leesavontuur",
  },
  en: {
    tag: "Play with sounds, letters and words",
    soon: "Klankavontuur is coming soon: games that teach young children their sounds, in Afrikaans and English, to get ready for Leesavontuur.",
    play: "Play",
    logIn: "Log in",
    lees: "Does your child already know the sounds? Go to Leesavontuur",
  },
};

/** Klankavontuur's front page. Until the launch only staff can play (the games are being tested). */
export default async function KlankHome() {
  const [session, locale] = await Promise.all([getSession(), getLocale()]);
  const t = text[locale];
  const staff = session ? isStaff(session.profile) : false;
  return (
    <div className="klank-app">
      <header>
        <h1 className="brand">
          Klankavontuur<small>{t.tag}</small>
        </h1>
      </header>
      <main>
        <div className="panel center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/klank/images/train.webp" alt="" width={220} height={220} style={{ maxWidth: "60%", height: "auto" }} />
          <p style={{ fontSize: 20 }}>{t.soon}</p>
          {staff ? (
            <Link className="button primary big" href={await klankHref("/speel")}>
              {t.play}
            </Link>
          ) : !session ? (
            <Link className="button" href={`/login?next=${encodeURIComponent(await klankHref("/speel"))}`}>
              {t.logIn}
            </Link>
          ) : null}
          <p style={{ marginTop: 24 }}>
            <a href="https://www.leesavontuur.co.za">{t.lees}</a>
          </p>
        </div>
      </main>
    </div>
  );
}
