import { expect, it } from "vitest";
import { NAME, countName, renameDeep, renameInText } from "./rename";

it("changes whole names only, with the same capitals", () => {
  expect(renameInText("Sipho en Lerato speel. Lerato se hond blaf.", "Lerato", "Liezl")).toEqual({ text: "Sipho en Liezl speel. Liezl se hond blaf.", count: 2 });
  expect(renameInText("Lerato's kite. Leratosaurus.", "Lerato", "Liezl").text).toBe("Liezl's kite. Leratosaurus.");
  expect(renameInText("Annelie en Anneliese", "Annelie", "Hanna").text).toBe("Hanna en Anneliese");
  expect(renameInText("die aisha-boom", "Aisha", "Anri").count).toBe(0);
});

it("changes the name in every part of a lesson and keeps its shape", () => {
  const lesson = {
    title: "Sipho se fiets",
    passage: { text: "Sipho ry.\nSipho val.", layout: "lines" },
    comprehension: [{ q: "Wat doen Sipho?", options: ["Sipho ry", "Hy slaap"], correct: 0 }],
    level: 2,
  };
  const r = renameDeep(lesson, "Sipho", "Ruan");
  expect(r.count).toBe(5);
  expect(r.value).toEqual({
    title: "Ruan se fiets",
    passage: { text: "Ruan ry.\nRuan val.", layout: "lines" },
    comprehension: [{ q: "Wat doen Ruan?", options: ["Ruan ry", "Hy slaap"], correct: 0 }],
    level: 2,
  });
  expect(countName(lesson, "Sipho")).toBe(5);
});

it("accepts names as the owner types them", () => {
  expect(NAME.test("Liezl")).toBe(true);
  expect(NAME.test("Anna-Marie")).toBe(true);
  expect(NAME.test("Sanè")).toBe(true);
  expect(NAME.test("<b>")).toBe(false);
  expect(NAME.test("")).toBe(false);
});
