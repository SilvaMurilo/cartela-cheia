import assert from "node:assert/strict";
import { randomInt } from "node:crypto";
import { test } from "node:test";
import { canWin, evaluateCard, generateCard, isValidCard } from "../app/lib/bingo.ts";
import { nameKey, parseMoney } from "../app/lib/format.ts";
import { bagSamples } from "../app/lib/sound.ts";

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
  assert.deepEqual([line.lines, line.lineAt, line.bingoAt, line.missing], [[2], 4, null, 20]);

  const full = evaluateCard(card, [...middle, ...others]);
  assert.deepEqual([full.lines.length, full.lineAt, full.bingoAt, full.missing], [10, 4, 24, 0]);
});

test("linha vale na horizontal e na vertical, mas não na diagonal", () => {
  const card = generateCard(randomInt);
  const at = (...cells: number[]) => evaluateCard(card, cells.map((i) => card[i]!));
  assert.deepEqual([at(0, 5, 10, 15, 20).lines, at(0, 5, 10, 15, 20).lineAt], [[5], 5]);
  assert.deepEqual([at(2, 7, 17, 22).lines, at(2, 7, 17, 22).lineAt], [[7], 4]); // passa pelo centro livre
  assert.deepEqual(at(0, 1, 2, 3, 4).lines, [0]);
  assert.deepEqual(at(0, 6, 18, 24).lines, []);
});

test("a segunda linha da cartela precisa ser outra linha", () => {
  const card = generateCard(randomInt);
  const one = evaluateCard(card, [0, 1, 2, 3, 4].map((i) => card[i]!));
  assert.deepEqual([canWin(one, "linha", 0), canWin(one, "linha", 1), canWin(one, "cheia", 0)], [true, false, false]);
  const full = evaluateCard(card, card);
  assert.deepEqual([canWin(full, "linha", 1), canWin(full, "cheia", 0), canWin(full, "cheia", 1)], [true, true, false]);
});

test("som do saco tem volume e não estoura", () => {
  const samples = bagSamples(8000);
  assert.ok(samples.every((s) => Number.isFinite(s) && Math.abs(s) <= 0.91));
  assert.ok(samples.some((s) => Math.abs(s) > 0.5));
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
