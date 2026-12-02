"use client";

import "./klank.css";
import { useEffect, useRef } from "react";
import type { KlankPayload } from "@/lib/klank/payload";
import { mountKlank } from "./engine";

const STATE_KEY = "klank-state";

/** Klankavontuur's game area: the prototype's header and games, filled with the published content. */
export function KlankPlayer({ payload, lang }: { payload: KlankPayload; lang: "af" | "en" }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The last language and level used on this device (until parents choose them per child, step 3).
    let saved: { lang?: string; level?: number } = {};
    try {
      saved = JSON.parse(localStorage.getItem(STATE_KEY) || "{}");
    } catch {}
    const stop = mountKlank(root.current!, payload, {
      lang: saved.lang === "en" || saved.lang === "af" ? saved.lang : lang,
      level: saved.level === 2 ? 2 : 1,
      onChange: (s) => {
        try {
          localStorage.setItem(STATE_KEY, JSON.stringify(s));
        } catch {}
      },
    });
    return stop;
  }, [payload, lang]);
  return (
    <div className="klank-app" ref={root}>
      <header>
        <h1 className="brand" id="home">
          Klankavontuur
          <small id="tag" />
        </h1>
        <div className="lang">
          <button className="small" data-l="af" type="button">
            Afrikaans
          </button>
          <button className="small" data-l="en" type="button">
            English
          </button>
        </div>
      </header>
      <main id="main" />
    </div>
  );
}
