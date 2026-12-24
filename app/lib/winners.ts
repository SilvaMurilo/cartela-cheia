import { evaluateCard } from "./bingo.ts";
import type { AdminPlayer, AdminState } from "./types.ts";

export type Winner = { player: AdminPlayer; lineAt: number; bingoAt: number | null };

/** Quem fez linha ou bingo: bingos primeiro, e em cada grupo quem completou antes. */
export function findWinners({ players, round }: AdminState): Winner[] {
  const first = (values: (number | null)[]) => {
    const found = values.filter((v) => v !== null);
    return found.length ? Math.min(...found) : null;
  };
  return players
    .flatMap((player) => {
      const results = player.cards.map((card) => evaluateCard(card.numbers, round.draws));
      const lineAt = first(results.map((r) => r.lineAt));
      if (lineAt === null) return [];
      return [{ player, lineAt, bingoAt: first(results.map((r) => r.bingoAt)) }];
    })
    .sort((a, b) => (a.bingoAt ?? 100) - (b.bingoAt ?? 100) || a.lineAt - b.lineAt);
}
