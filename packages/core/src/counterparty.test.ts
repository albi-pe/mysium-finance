import { expect, test } from "bun:test";
import { counterparty } from "./counterparty";
import { isoDate, rappen } from "./parsers/common";

test("rappen", () => {
  expect(rappen("1'234.50")).toBe(123450);
  expect(rappen("-200.00")).toBe(-20000);
  expect(rappen("1 000.00")).toBe(100000);
  expect(rappen("12.5")).toBeUndefined();
});

test("isoDate", () => {
  expect(isoDate("05.10.25")).toBe("2025-10-05");
  expect(isoDate("06.10.2026")).toBe("2026-10-06");
});

test("counterparty", () => {
  expect(counterparty("Pizzeria Roma Bern", [])).toBe("Pizzeria Roma Bern");
  expect(
    counterparty("APPLE PAY KAUF/DIENSTLEISTUNG VOM", ["06.10.2026", "KARTEN NR. XXXX8183", "IMBISS CAMPUS", "WINDISCH (CH)"]),
  ).toBe("IMBISS CAMPUS");
});

test("counterparty across wrapped labels", () => {
  expect(counterparty("GUTSCHRIFT", ["CH00 0000 0000 0000 0000 0", "ABSENDER:", "VISANA AG"])).toBe("VISANA AG");
  expect(counterparty("TWINT KAUF/DIENSTLEISTUNG", ["VOM 24.03.2026", "SBB EASYRIDE", "BERN (CH)"])).toBe("SBB EASYRIDE");
  expect(counterparty("TWINT GELD EMPFANGEN", ["VOM 13.06.2024", "VON TELEFON-NR. +41000", "AN TELEFON-NR. +41000", "MUSTER, ANNA"])).toBe("MUSTER, ANNA");
});
