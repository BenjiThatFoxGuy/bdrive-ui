import { describe, expect, test } from "bun:test";
import { hasEnclosedTransparency } from "./transparent-interior";

function alphaImage(rows: string[]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(rows.length * rows[0]!.length * 4);
  rows.forEach((row, y) => {
    [...row].forEach((value, x) => {
      pixels[(y * row.length + x) * 4 + 3] = value === "#" ? 255 : 0;
    });
  });
  return pixels;
}

describe("hasEnclosedTransparency", () => {
  test("ignores transparent space around a finished sticker silhouette", () => {
    const pixels = alphaImage([
      "..........",
      "..######..",
      "..######..",
      "..######..",
      "..######..",
      "..######..",
      "..######..",
      "..######..",
      "..........",
      "..........",
    ]);

    expect(hasEnclosedTransparency(pixels, 10, 10)).toBe(false);
  });

  test("detects a substantial transparent region enclosed by linework", () => {
    const pixels = alphaImage([
      "..........",
      "..######..",
      "..#....#..",
      "..#....#..",
      "..#....#..",
      "..#....#..",
      "..######..",
      "..........",
      "..........",
      "..........",
    ]);

    expect(hasEnclosedTransparency(pixels, 10, 10)).toBe(true);
  });

  test("ignores tiny enclosed transparent details", () => {
    const pixels = alphaImage([
      "..........",
      "..######..",
      "..######..",
      "..##.###..",
      "..######..",
      "..######..",
      "..######..",
      "..........",
      "..........",
      "..........",
    ]);

    expect(hasEnclosedTransparency(pixels, 10, 10)).toBe(false);
  });
});
