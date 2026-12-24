import { letterOf } from "~/lib/bingo";
import { money, parseMoney } from "~/lib/format";
import { json, reply, unauthorized } from "~/server/api.server";
import { parseBackup, restoreBackup, summarize } from "~/server/backup.server";
import * as game from "~/server/game.server";
import { isAdmin } from "~/server/session.server";
import type { Route } from "./+types/api-admin";

export async function loader({ request }: Route.LoaderArgs) {
  return (await isAdmin(request)) ? json(await game.getAdminState()) : unauthorized();
}

export async function action({ request }: Route.ActionArgs) {
  if (!(await isAdmin(request))) return unauthorized();
  const form = await request.formData();
  return reply(() => run(form), game.getAdminState);
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function run(form: FormData): Promise<{ message: string; data?: unknown }> {
  const text = (name: string) => String(form.get(name) ?? "");
  const amount = () => {
    const cents = parseMoney(text("amount"));
    if (cents === null) throw new game.GameError("Valor inválido. Exemplo: 10,50");
    return cents;
  };
  const playerId = () => {
    if (!UUID.test(text("playerId"))) throw new game.GameError("Jogador não encontrado.");
    return text("playerId");
  };
  const roundId = Number(text("roundId"));

  switch (text("intent")) {
    case "sortear": {
      const number = await game.drawNumber(roundId, Number(text("drawn")));
      return { message: `Saiu ${letterOf(number)} ${number}` };
    }
    case "criar-jogador": {
      const name = await game.createPlayer(text("name"), amount());
      return { message: `${name} já pode jogar. A senha é 123.` };
    }
    case "renomear-jogador":
      return { message: `Nome alterado para ${await game.renamePlayer(playerId(), text("name"))}.` };
    case "excluir-jogador":
      return { message: `${await game.deletePlayer(playerId())} saiu do jogo.` };
    case "adicionar-saldo":
    case "remover-saldo": {
      const sign = text("intent") === "adicionar-saldo" ? 1 : -1;
      const { name, balance } = await game.adjustBalance(playerId(), sign * amount());
      return { message: `${name} agora tem ${money(balance)}.` };
    }
    case "premiar": {
      const cents = amount();
      const { name } = await game.payPrize(playerId(), roundId, cents);
      return { message: `Prêmio de ${money(cents)} para ${name}!` };
    }
    case "preco": {
      const cents = amount();
      await game.setCardPrice(cents);
      return { message: `Cada cartela custa ${money(cents)}.` };
    }
    case "fim-da-rodada":
      return { message: `Rodada ${await game.endRound(roundId)} aberta. Já podem comprar cartelas.` };
    case "conferir-backup":
      return { message: "", data: summarize(parseBackup(text("backup"))) };
    case "restaurar-backup":
      await restoreBackup(parseBackup(text("backup")));
      return { message: "Backup restaurado." };
    default:
      throw new game.GameError("Ação desconhecida.");
  }
}
