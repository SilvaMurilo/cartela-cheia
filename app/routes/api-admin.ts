import { letterOf } from "~/lib/bingo";
import { money, parseMoney, plural } from "~/lib/format";
import { json, reply, unauthorized } from "~/server/api.server";
import { parseBackup, restoreBackup, summarize } from "~/server/backup.server";
import * as game from "~/server/game.server";
import { isPlayIntent, play } from "~/server/play.server";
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
    case "saldo": {
      const mode = text("mode");
      if (mode !== "adicionar" && mode !== "remover" && mode !== "definir") break;
      const all = text("playerId") === "todos";
      const changed = await game.adjustBalance(all ? null : playerId(), mode, amount());
      return {
        message: all
          ? `Saldo ajustado para ${plural(changed.length, "jogador", "jogadores")}.`
          : `${changed[0]!.name} agora tem ${money(changed[0]!.balance)}.`,
      };
    }
    case "marcar-sozinho": {
      const auto = text("auto") === "1";
      const name = await game.setAutoMark(playerId(), auto);
      return { message: auto ? `As cartelas de ${name} marcam sozinhas.` : `${name} marca tocando nos números.` };
    }
    case "organizador-joga":
      return { message: `${await game.joinAsHost(text("name"), text("amount").trim() ? amount() : 0)} está no jogo!` };
    case "organizador-sai":
      await game.leaveAsHost();
      return { message: "Você saiu do jogo. O jogador continua cadastrado." };
    case "metas":
      await game.setGoals(roundId, Number(text("lines")), Number(text("fulls")));
      return { message: "" };
    case "pausar":
      await game.setPaused(roundId, true);
      return { message: "Jogo pausado." };
    case "continuar":
      await game.setPaused(roundId, false);
      return { message: "O jogo continua!" };
    case "confirmar-ganhador": {
      const kind = text("kind");
      if (kind !== "linha" && kind !== "cheia") break;
      const cents = text("amount").trim() ? amount() : 0;
      const name = await game.confirmWin({ roundId, cardId: Number(text("cardId")), kind, amount: cents });
      const prize = cents ? ` Prêmio de ${money(cents)}.` : "";
      return { message: `${kind === "linha" ? "Linha" : "Cheia"} de ${name}!${prize}` };
    }
    case "recusar-aviso":
      await game.rejectClaim(roundId, Number(text("claimId")));
      return { message: "Aviso recusado." };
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
    default: {
      if (!isPlayIntent(text("intent"))) break;
      const host = await game.findHost();
      if (!host) throw new game.GameError("Entre no jogo antes de usar cartelas.");
      return play(host, form);
    }
  }
  throw new game.GameError("Ação desconhecida.");
}
