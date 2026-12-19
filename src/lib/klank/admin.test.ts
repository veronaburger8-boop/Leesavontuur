import { describe, expect, it } from "vitest";
import { audioType, checkWord, clipLabel, parseChunks, pictureName, sightClip, wordClip } from "./admin";

describe("Klankavontuur admin checks", () => {
  it("reads sound pieces written in different ways", () => {
    expect(parseChunks("s-k-aa-p")).toEqual(["s", "k", "aa", "p"]);
    expect(parseChunks(" Sh, i , p ")).toEqual(["sh", "i", "p"]);
    expect(parseChunks("k a t")).toEqual(["k", "a", "t"]);
  });

  it("only accepts pieces that spell the word", () => {
    expect(checkWord("skaap", ["s", "k", "aa", "p"])).toBeNull();
    expect(checkWord("skaap", ["s", "k", "a", "p"])).toBe("spelling");
    expect(checkWord("Kat", ["k", "a", "t"])).toBe("word");
    expect(checkWord("kat", [])).toBe("chunks");
    expect(checkWord("sê", ["s", "ê"])).toBeNull();
  });

  it("names recordings and pictures as the games expect", () => {
    expect(wordClip("af", "skaap")).toBe("af-wrd-skaap");
    expect(sightClip("af", "sê")).toBe("af-sig-se");
    expect(pictureName("ice cream")).toBe("ice-cream.webp");
    expect(clipLabel("af-phr-tik_op_elke_wa")).toBe("tik op elke wa");
  });

  it("recognises MP3 and M4A recordings, and nothing else", () => {
    const b = (...x: number[]) => new Uint8Array([...x, ...Array(12).fill(0)]);
    expect(audioType(b(0x49, 0x44, 0x33))).toBe("audio/mpeg");
    expect(audioType(b(0xff, 0xfb))).toBe("audio/mpeg");
    expect(audioType(b(0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70))).toBe("audio/mp4");
    expect(audioType(b(0x52, 0x49, 0x46, 0x46))).toBeNull(); // WAV
  });
});
