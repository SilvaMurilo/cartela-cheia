import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { test } from "node:test";
import { evaluateCard, generateCard, isValidCard } from "../app/lib/bingo.ts";
import { nameKey, parseMoney } from "../app/lib/format.ts";

test("cartelas geradas respeitam colunas, centro livre e não repetem números", () => {
  for (let i = 0; i < 2000; i++) assert.ok(isValidCard(generateCard(randomInt)));
});

test("isValidCard recusa cartelas adulteradas", () => {
  const card = generateCard(randomInt);
  assert.equal(isValidCard(card.with(12, 40)), false);
  assert.equal(isValidCard(card.with(0, 75)), false);
  assert.equal(isValidCard(card.with(0, card[5]!)), false);
  assert.equal(isValidCard(card.slice(1)), false);
});

test("linha e bingo são detectados na bola certa", () => {
  const card = generateCard(randomInt);
  const middle = card.slice(10, 15).filter(Boolean);
  const others = card.filter((n) => n && !middle.includes(n));

  assert.equal(evaluateCard(card, []).missing, 24);
  assert.equal(evaluateCard(card, middle.slice(0, 3)).lineAt, null);

  const line = evaluateCard(card, middle);
  assert.deepEqual([line.rows, line.lineAt, line.bingoAt, line.missing], [[2], 4, null, 20]);

  const full = evaluateCard(card, [...middle, ...others]);
  assert.deepEqual([full.rows.length, full.lineAt, full.bingoAt, full.missing], [5, 4, 24, 0]);
});

test("coluna completa não conta como linha", () => {
  const card = generateCard(randomInt);
  assert.equal(evaluateCard(card, [0, 5, 10, 15, 20].map((i) => card[i]!)).lineAt, null);
});

test("valores em dinheiro", () => {
  const cases: [string, number | null][] = [
    ["10", 1000], ["10,50", 1050], ["10.5", 1050], ["1.000", 100000], ["1.000,25", 100025],
    ["R$ 2,00", 200], ["0", 0], ["", null], ["-5", null], ["abc", null], ["1,234", null], ["9999999", null],
  ];
  for (const [input, expected] of cases) assert.equal(parseMoney(input), expected, input);
});

test("nome ignora maiúsculas, acentos decompostos e espaços extras", () => {
  assert.equal(nameKey("  VÓ   Lúcia "), nameKey("vo\u0301 lu\u0301cia"));
});
