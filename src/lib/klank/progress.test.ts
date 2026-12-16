import { describe, expect, it } from "vitest";
import { minutes, starsFor, suggestLevelUp } from "./progress";

describe("Klankavontuur level-up suggestion", () => {
  it("suggests the next level after three sessions in a row at 90% or more", () => {
    expect(suggestLevelUp([95, 90, 100], 0, 1, 2)).toBe(true);
    expect(suggestLevelUp([70, 95, 90, 100], 0, 1, 2)).toBe(true);
    expect(suggestLevelUp([95, 89, 100], 0, 1, 2)).toBe(false);
    expect(suggestLevelUp([95, 100], 0, 1, 2)).toBe(false);
  });

  it("never suggests past the last level", () => {
    expect(suggestLevelUp([100, 100, 100], 0, 2, 2)).toBe(false);
  });

  it("waits for three new sessions after the parent said not yet", () => {
    expect(suggestLevelUp([95, 95, 95], 3, 1, 2)).toBe(false);
    expect(suggestLevelUp([95, 95, 95, 95, 95], 3, 1, 2)).toBe(false);
    expect(suggestLevelUp([95, 95, 95, 95, 95, 95], 3, 1, 2)).toBe(true);
  });

  it("gives stars and times as the prototype", () => {
    expect(starsFor(4, 5)).toBe(3);
    expect(starsFor(3, 5)).toBe(2);
    expect(starsFor(1, 5)).toBe(1);
    expect(starsFor(0, 0)).toBe(3);
    expect(minutes(95)).toBe("1:35");
  });
});
