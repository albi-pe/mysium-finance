import { expect, test } from "bun:test";
import { dropOverprint, type Word } from "../pdf";
import { closeEnough, decimal, joinThousands } from "./common";

const w = (text: string, x0: number, x1 = x0 + text.length * 4, y1 = 100): Word => ({ page: 1, text, x0, x1, y0: y1 - 8, y1 });

test("joinThousands joins a thousands gap, not a column gap", () => {
  expect(joinThousands([w("6", 332, 337), w("144.13", 340)]).map((x) => x.text)).toEqual(["6144.13"]);
  expect(joinThousands([w("6", 300, 305), w("144.13", 340)]).map((x) => x.text)).toEqual(["6", "144.13"]);
});

test("decimal", () => {
  expect(decimal("0.542")).toBe(0.542);
  expect(decimal("9,5")).toBe(9.5);
  expect(decimal("1'234.5")).toBe(1234.5);
  expect(decimal("CHF")).toBeUndefined();
});

test("closeEnough allows only printed-precision rounding", () => {
  // 0.542 × 182.51 = 98.92, printed 99.01: units are cut to 3 places, worth up to 9 Rp. at this price.
  expect(closeEnough(0.542, 182.51, 9901)).toBe(true);
  expect(closeEnough(4.963, 179.37, 89021)).toBe(true);
  expect(closeEnough(4.963, 179.37, 89121)).toBe(false);
});

test("dropOverprint keeps one of each faked-bold glyph", () => {
  const line = [w("Z", 10), w("Z", 10.3), w("a", 15), w("a", 15.2), w("a", 25)];
  expect(dropOverprint(line).map((x) => `${x.text}@${x.x0}`)).toEqual(["Z@10", "a@15", "a@25"]);
});
