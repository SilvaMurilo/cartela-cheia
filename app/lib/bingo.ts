// Regras puras do bingo, usadas no servidor e na tela.

import type { Kind } from "./types.ts";

export const LETTERS = ["B", "I", "N", "G", "O"] as const;
export const MAX_NUMBER = 75;
export const FREE_INDEX = 12;
export const CARD_SIZE = 25;

/** Coluna (0 a 4) a que um número de 1 a 75 pertence. */
export const columnOf = (n: number) => Math.floor((n - 1) / 15);
export const letterOf = (n: number) => LETTERS[columnOf(n)]!;

const FIVE = [0, 1, 2, 3, 4];
/** Casas de cada linha: 0 a 4 são as horizontais, 5 a 9 as verticais. */
export const CARD_LINES = [
  ...FIVE.map((row) => FIVE.map((col) => row * 5 + col)),
  ...FIVE.map((col) => FIVE.map((row) => row * 5 + col)),
];

export type Evaluation = {
  /** Índices (0 a 24) das casas marcadas. */
  marked: boolean[];
  /** Linhas completas, horizontais ou verticais (índices de CARD_LINES). */
  lines: number[];
  /** Quantos números faltam para a cartela cheia. */
  missing: number;
  /** Em qual bola a primeira linha saiu, ou null. */
  lineAt: number | null;
  /** Em qual bola a cartela encheu, ou null. */
  bingoAt: number | null;
};

/** Avalia uma cartela contra uma lista de números: os sorteados, em ordem, ou os marcados. */
export function evaluateCard(numbers: number[], draws: number[]): Evaluation {
  const order = new Map(draws.map((n, i) => [n, i + 1]));
  const hitAt = numbers.map((n, i) => (i === FREE_INDEX ? 0 : (order.get(n) ?? Infinity)));
  const lineAt = CARD_LINES.map((line) => Math.max(...line.map((i) => hitAt[i]!)));
  const finite = (n: number) => (Number.isFinite(n) ? n : null);
  return {
    marked: hitAt.map(Number.isFinite),
    lines: lineAt.flatMap((at, line) => (Number.isFinite(at) ? [line] : [])),
    missing: hitAt.filter((at) => !Number.isFinite(at)).length,
    lineAt: finite(Math.min(...lineAt)),
    bingoAt: finite(Math.max(...hitAt)),
  };
}

/**
 * Ainda há linha ou cheia para premiar nesta cartela? `won` é quantas desse tipo
 * ela já ganhou: a segunda linha precisa ser outra linha.
 */
export const canWin = (result: Evaluation, kind: Kind, won: number) =>
  kind === "linha" ? result.lines.length > won : result.bingoAt !== null && won === 0;

/** Confere formato, faixas das colunas, centro livre e repetição. */
export function isValidCard(numbers: number[]): boolean {
  return (
    numbers.length === CARD_SIZE &&
    new Set(numbers).size === CARD_SIZE &&
    numbers.every((n, i) =>
      i === FREE_INDEX
        ? n === 0
        : Number.isInteger(n) && n >= 1 && n <= MAX_NUMBER && columnOf(n) === i % 5,
    )
  );
}

/** Gera uma cartela. `randomInt(max)` deve devolver um inteiro de 0 a max - 1. */
export function generateCard(randomInt: (max: number) => number): number[] {
  const card = new Array<number>(CARD_SIZE).fill(0);
  for (let col = 0; col < 5; col++) {
    const pool = Array.from({ length: 15 }, (_, i) => col * 15 + i + 1);
    for (let row = 0; row < 5; row++) {
      card[row * 5 + col] = pool.splice(randomInt(pool.length), 1)[0]!;
    }
  }
  card[FREE_INDEX] = 0;
  return card;
}
