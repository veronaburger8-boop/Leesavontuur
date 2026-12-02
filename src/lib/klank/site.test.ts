import { describe, expect, it } from "vitest";
import { isKlankHost, klankRewrite } from "./site";

describe("Klankavontuur's own address", () => {
  it("recognises its address", () => {
    expect(isKlankHost("klankavontuur.co.za")).toBe(true);
    expect(isKlankHost("www.klankavontuur.co.za")).toBe(true);
    expect(isKlankHost("www.leesavontuur.co.za")).toBe(false);
    expect(isKlankHost(null)).toBe(false);
  });

  it("shows its own pages, but shares signing in and the policies", () => {
    expect(klankRewrite("/")).toBe("/ka");
    expect(klankRewrite("/speel")).toBe("/ka/speel");
    expect(klankRewrite("/login")).toBeNull();
    expect(klankRewrite("/auth/confirm")).toBeNull();
    expect(klankRewrite("/privacy")).toBeNull();
    expect(klankRewrite("/ka/manifest.webmanifest")).toBeNull();
  });
});
