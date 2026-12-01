import { describe, expect, it } from "vitest";
import { imagesIn, sentenceClips, slug, soundClip, textClip } from "./clips";

const has = (ids: string[]) => (id: string) => ids.includes(id);

describe("Klankavontuur recording names (as in the prototype)", () => {
  it("makes slugs the prototype's way", () => {
    expect(slug("Bou die woord vir die prentjie.")).toBe("bou_die_woord_vir_die_prentjie");
    expect(slug("sê")).toBe("se");
    expect(slug("’n")).toBe("n");
    expect(slug("Ek sien met my kleine ogie iets wat begin met")).toBe("ek_sien_met_my_kleine_ogie_iets_wat_begin_met");
    expect(slug("!!!")).toBe("x");
  });

  it("finds sound clips, with ll using the l recording", () => {
    expect(soundClip("en", "sh", has(["en-snd-sh"]))).toBe("en-snd-sh");
    expect(soundClip("en", "ll", has(["en-snd-l"]))).toBe("en-snd-l");
    expect(soundClip("af", "aa", has([]))).toBeNull();
  });

  it("tries word, then sight word, then phrase, and ignores a trailing …", () => {
    expect(textClip("af", "kat", has(["af-wrd-kat", "af-phr-kat"]))).toBe("af-wrd-kat");
    expect(textClip("af", "die", has(["af-sig-die"]))).toBe("af-sig-die");
    expect(textClip("af", "Soek die letter…", has(["af-phr-soek_die_letter"]))).toBe("af-phr-soek_die_letter");
    expect(textClip("en", "zebra", has([]))).toBeNull();
  });

  it("reads a sentence whole when recorded, otherwise word by word", () => {
    expect(sentenceClips("af", "Die kat sit.", has(["af-phr-die_kat_sit"])).clips).toEqual(["af-phr-die_kat_sit"]);
    expect(sentenceClips("af", "Die rob is nat.", has(["af-sig-die", "af-wrd-rob", "af-sig-is"]))).toEqual({
      clips: ["af-sig-die", "af-wrd-rob", "af-sig-is"],
      missing: ["nat"],
    });
  });

  it("finds picture names anywhere in content", () => {
    expect(imagesIn({ pic: "[uil.webp][boom.webp]", o: [["bal", "[bal.webp]"]] })).toEqual(["uil.webp", "boom.webp", "bal.webp"]);
  });
});
