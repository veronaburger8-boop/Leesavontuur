import "./klank.css";
import Link from "next/link";
import { klankText } from "@/lib/klank/text";

/** After a child's free session, without a subscription: a friendly stop, and the way for a grown-up to subscribe. */
export function KlankLocked({ name, locale, parentsHref, chooseHref }: { name: string; locale: "af" | "en"; parentsHref: string; chooseHref: string }) {
  const t = klankText[locale];
  return (
    <div className="klank-app">
      <header>
        <h1 className="brand">Klankavontuur</h1>
        <Link className="button small" href={chooseHref}>
          🧒 {name}
        </Link>
      </header>
      <main>
        <div className="panel center">
          <div className="win">
            <div className="stars">⭐⭐⭐</div>
            <h3>{t.lockedTitle}</h3>
            <p style={{ fontSize: 20 }}>{t.lockedText(name)}</p>
            <Link className="button primary big" href={`${parentsHref}#pay`}>
              {t.lockedParent}
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
