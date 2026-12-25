import { money, plural } from "../lib/format.ts";
import { buyCards, claimWin, GameError, markNumbers, sellCards } from "./game.server.ts";

const INTENTS = ["comprar", "vender", "marcar", "avisar"];
export const isPlayIntent = (intent: string) => INTENTS.includes(intent);

const MAX_MARKS = 500;

/** Ações de quem joga: valem para os jogadores e para o organizador quando ele joga. */
export async function play(playerId: string, form: FormData): Promise<{ message: string }> {
  const text = (name: string) => String(form.get(name) ?? "");
  const roundId = Number(text("roundId"));

  switch (text("intent")) {
    case "comprar": {
      const quantity = Number(text("quantity"));
      await buyCards(playerId, { quantity, price: Number(text("price")), roundId });
      return { message: `${plural(quantity, "cartela comprada", "cartelas compradas")}. Boa sorte!` };
    }
    case "vender": {
      const { sold, amount } = await sellCards(playerId, roundId, text("cards").split(",").map(Number));
      return { message: `${plural(sold, "cartela vendida", "cartelas vendidas")}. Voltou ${money(amount)}.` };
    }
    case "marcar": {
      // "cartela:número,cartela:número"
      const marks = text("marks")
        .split(",")
        .map((mark) => mark.split(":").map(Number))
        .map(([cardId, number]) => ({ cardId: cardId!, number: number! }));
      if (marks.length > MAX_MARKS || !marks.every((m) => Number.isInteger(m.cardId) && Number.isInteger(m.number))) {
        break;
      }
      const early = await markNumbers(playerId, roundId, marks);
      if (early.length) {
        throw new GameError(
          early.length === 1 ? `O ${early[0]} ainda não saiu.` : `Ainda não saíram: ${early.join(", ")}.`,
        );
      }
      return { message: "" };
    }
    case "avisar": {
      const kind = text("kind");
      if (kind !== "linha" && kind !== "cheia") break;
      await claimWin(playerId, { roundId, cardId: Number(text("cardId")), kind });
      return { message: "Aviso enviado! Espere a conferência." };
    }
  }
  throw new GameError("Ação desconhecida.");
}
