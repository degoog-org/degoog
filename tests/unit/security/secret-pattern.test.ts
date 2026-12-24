import { describe, expect, test } from "bun:test";
import { secretPattern } from "../../../src/server/utils/security/secret-pattern";

const SECRET = "Zq/7 x+é&9=\"Lm";

const mask = (text: string, ...secrets: string[]): string => {
  const known = secretPattern(secrets);
  return known ? text.replace(known, "***") : text;
};

describe("finding a known secret in a text", () => {
  const written: Record<string, string> = {
    "as it is": SECRET,
    "encoded for a url": encodeURIComponent(SECRET),
    "encoded for a url in lower case": encodeURIComponent(SECRET).toLowerCase().replace("zq", "Zq").replace("lm", "Lm"),
    "encoded twice": encodeURIComponent(encodeURIComponent(SECRET)),
    "as a form field": new URLSearchParams({ v: SECRET }).toString().slice(2),
    "in a parsed url": new URL(`http://127.0.0.1/?v=${SECRET.replace("&", "%26")}`).search.slice(3),
    "in json": JSON.stringify(SECRET).slice(1, -1),
    "in json without accents": JSON.stringify(SECRET).slice(1, -1).replace("é", "\\u00e9"),
    "in json from php": SECRET.replaceAll("/", "\\/").replaceAll('"', '\\"'),
    "in base64": Buffer.from(SECRET).toString("base64"),
    "in base64 made by btoa": btoa(SECRET),
    "in base64 for urls": Buffer.from(SECRET).toString("base64url"),
  };

  for (const [how, text] of Object.entries(written)) {
    test(how, () => {
      expect(mask(`before ${text} after`, SECRET)).toBe("before *** after");
    });
  }

  test("inside a basic login, whoever signs in", () => {
    for (const user of ["a", "ab", "abc", "keeper"]) {
      const login = Buffer.from(`${user}:${SECRET}`).toString("base64");
      const [before, after] = mask(login, SECRET).split("***");
      expect(Buffer.from(before, "base64").toString()).toBe(`${user}:`.slice(0, Math.floor((before.length * 3) / 4)));
      expect(after).toBe("");
    }
  });

  test("a short one only where a whole value stands", () => {
    expect(mask('a cat at http://127.0.0.1/a/?q=a&x=cat "a" after a while', "a")).toBe(
      'a cat at http://127.0.0.1/***/?q=***&x=cat "***" after a while',
    );
  });

  test("the longest one wins when they overlap", () => {
    expect(mask("?key=abcdefgh-ijkl", "abcdefgh", "abcdefgh-ijkl")).toBe("?key=***");
  });

  test("empty values hide nothing", () => {
    expect(mask("nothing to hide here", "", "  ", "\n")).toBe("nothing to hide here");
    expect(secretPattern([])).toBeNull();
  });

  test("a text full of near misses stays quick", () => {
    const start = performance.now();
    const text = "abcdefg%25%25".repeat(80_000);
    expect(mask(text, "abcdefgh%", "%%%%%%%%%x")).toBe(text);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
