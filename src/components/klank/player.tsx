"use client";

import "./klank.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { recordKlankUnknown, saveKlankSession } from "@/app/ka/actions";
import type { KlankPayload } from "@/lib/klank/payload";
import { type KlankOptions, mountKlank } from "./engine";

const STATE_KEY = "klank-state";

export interface KlankChildState {
  id: string;
  name: string;
  levels: Record<"af" | "en", number>;
  history: Record<string, number[]>;
  lastGames: Record<string, string[]>;
  practise: Record<string, string[]>;
}

/**
 * Klankavontuur's game area: the prototype's header and games, filled with the
 * published content. With a child chosen, the parent's levels apply and each
 * finished session is saved for the parent report.
 */
export function KlankPlayer({
  payload,
  lang,
  child,
  chooseHref,
  trial = false,
}: {
  payload: KlankPayload;
  lang: "af" | "en";
  child?: KlankChildState;
  chooseHref?: string;
  /** The child's free session: only the session can be played. */
  trial?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    // The last language used on this device (and, without a child, the level).
    let saved: { lang?: string; level?: number } = {};
    try {
      saved = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    } catch {}
    const startLang = saved.lang === "en" || saved.lang === "af" ? saved.lang : lang;
    const opts: KlankOptions = {
      lang: startLang,
      level: child ? (child.levels[startLang] === 2 ? 2 : 1) : saved.level === 2 ? 2 : 1,
      onChange: (s) => {
        try {
          localStorage.setItem(STATE_KEY, JSON.stringify(s));
        } catch {}
      },
    };
    if (child) {
      // Copies, so the games can add to them while playing.
      opts.levels = child.levels;
      opts.history = structuredClone(child.history);
      opts.lastGames = structuredClone(child.lastGames);
      opts.practise = structuredClone(child.practise);
      let saving: Promise<void> = Promise.resolve();
      opts.onSession = (result) => {
        const attempt = (tries: number): Promise<void> =>
          saveKlankSession(child.id, result).then((ok) => {
            if (ok) setSaveFailed(false);
            else if (tries > 1) return new Promise((r) => setTimeout(r, 2000)).then(() => attempt(tries - 1));
            else setSaveFailed(true);
          }, () => (tries > 1 ? new Promise((r) => setTimeout(r, 2000)).then(() => attempt(tries - 1)) : setSaveFailed(true)));
        saving = attempt(3);
      };
      // Only the words, language and level are sent: nothing about the child.
      opts.onUnknown = (l, level, words) => void recordKlankUnknown(l, level, words).catch(() => {});
      if (trial) {
        opts.sessionOnly = true;
        // After the free session's report: wait for the session to be saved, then show what comes next.
        opts.onTrialDone = () => void saving.then(() => router.refresh());
      }
    }
    return mountKlank(root.current!, payload, opts);
  }, [payload, lang, child, trial, router]);
  return (
    <div className="klank-app" ref={root}>
      <header>
        <h1 className="brand" id="home">
          Klankavontuur
          <small id="tag" />
        </h1>
        <div className="lang">
          {child && chooseHref && (
            <Link className="button small" href={chooseHref} title={lang === "af" ? "Kies 'n ander kind" : "Choose another child"}>
              🧒 {child.name}
            </Link>
          )}
          <button className="small" data-l="af" type="button">
            Afrikaans
          </button>
          <button className="small" data-l="en" type="button">
            English
          </button>
        </div>
      </header>
      {saveFailed && (
        <p className="feedback bad" role="alert" style={{ textAlign: "center" }}>
          {lang === "af" ? "Die sessie kon nie gestoor word nie. Kyk of daar internet is." : "The session could not be saved. Check the internet connection."}
        </p>
      )}
      {trial && (
        <p className="notice info" style={{ maxWidth: 928, margin: "0 auto 12px", textAlign: "center" }}>
          {lang === "af" ? "Gratis sessie: speel die hele sessie om die verslag te sien." : "Free session: play the whole session to see the report."}
        </p>
      )}
      <main id="main" />
    </div>
  );
}
