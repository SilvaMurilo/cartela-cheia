import { randomInt } from "node:crypto";
import { canWin, evaluateCard, generateCard, MAX_NUMBER } from "../lib/bingo.ts";
import { cleanName, money, nameKey } from "../lib/format.ts";
import type {
  AdminState,
  BalanceMode,
  Claim,
  Kind,
  PlayerState,
  RoundInfo,
  TransactionType,
  Win,
} from "../lib/types.ts";
import { db, transaction, type Db } from "./db.server.ts";

/** Erro de regra do jogo, com mensagem pronta para mostrar na tela. */
export class GameError extends Error {}

export const MAX_CARDS_PER_PURCHASE = 20;
const MAX_GOAL = 20;

const isPgError = (error: unknown, code: string) =>
  error instanceof Error && (error as { code?: string }).code === code;

/**
 * Toda mudança no jogo passa por aqui. A trava na linha de settings coloca as
 * operações em fila: ninguém compra no meio de um sorteio ou do fim da rodada.
 */
export async function mutate<T>(run: (tx: Db, game: { cardPrice: number }) => Promise<T>) {
  try {
    return await transaction(async (tx) => {
      const { rows } = await tx.query(
        `select card_price_cents as "cardPrice" from settings where id = 1 for update`,
      );
      if (!rows[0]) throw new Error("Banco sem configuração: rode npm run db:setup.");
      return run(tx, rows[0]);
    });
  } catch (error) {
    if (isPgError(error, "23505")) throw new GameError("Já existe um jogador com esse nome.");
    if (isPgError(error, "23514")) throw new GameError("Valor fora do limite permitido.");
    throw error;
  }
}

async function openRound(q: Db): Promise<RoundInfo> {
  const { rows } = await q.query(
    `select r.id, r.number, r.line_goal as "lineGoal", r.full_goal as "fullGoal", r.paused,
            coalesce(array_agg(d.number::int order by d.position)
              filter (where d.number is not null), '{}') as draws
       from rounds r left join draws d on d.round_id = r.id
      where r.ended_at is null
      group by r.id`,
  );
  if (!rows[0]) throw new Error("Nenhuma rodada aberta: rode npm run db:setup.");
  return rows[0];
}

/** Evita que uma tela atrasada aja sobre uma rodada que já terminou. */
async function expectRound(tx: Db, roundId: number) {
  const round = await openRound(tx);
  if (round.id !== roundId) throw new GameError("Esta rodada já terminou. Confira a tela.");
  return round;
}

async function moveBalance(
  tx: Db,
  move: { playerId: string; roundId: number; type: TransactionType; amount: number },
) {
  const { rows } = await tx.query(
    `update players set balance_cents = balance_cents + $2
      where id = $1 and deleted_at is null and balance_cents + $2 >= 0
      returning name, balance_cents as balance`,
    [move.playerId, move.amount],
  );
  if (!rows[0]) {
    const { rowCount } = await tx.query(
      "select 1 from players where id = $1 and deleted_at is null",
      [move.playerId],
    );
    throw new GameError(rowCount ? "Saldo insuficiente." : "Jogador não encontrado.");
  }
  await record(tx, move);
  return rows[0] as { name: string; balance: number };
}

const record = (
  tx: Db,
  move: { playerId: string; roundId: number; type: TransactionType; amount: number },
) =>
  tx.query(
    "insert into transactions (player_id, round_id, type, amount_cents) values ($1, $2, $3, $4)",
    [move.playerId, move.roundId, move.type, move.amount],
  );

// ---------- Leitura ----------

const CARD_COLUMNS = `id, player_id as "playerId", numbers, price_cents as price, marks`;

/** Quem marca sozinho tem marcado tudo o que saiu; os outros, só o que tocaram. */
const marksOf = (card: { numbers: number[]; marks: number[] }, autoMark: boolean, draws: number[]) =>
  autoMark ? draws.filter((n) => card.numbers.includes(n)) : card.marks;

/** Vitórias e avisos em aberto da rodada, na ordem em que chegaram. */
async function roundClaims(q: Db, roundId: number): Promise<{ wins: Win[]; claims: Claim[] }> {
  const { rows } = await q.query(
    `select cl.id, cl.kind, cl.status, cl.ball, cl.card_id as "cardId", p.id as "playerId", p.name
       from claims cl join cards c on c.id = cl.card_id join players p on p.id = c.player_id
      where cl.round_id = $1 and (cl.status = 'ganhou' or (cl.status = 'aberto' and p.deleted_at is null))
      order by cl.id`,
    [roundId],
  );
  return {
    wins: rows
      .filter((r) => r.status === "ganhou")
      .map(({ id, name, cardId, kind }) => ({ id, name, cardId, kind })),
    claims: rows.filter((r) => r.status === "aberto").map(({ status, ...claim }) => claim),
  };
}

export async function getAdminState(): Promise<AdminState> {
  const round = await openRound(db());
  const [settings, players, cards, results] = await Promise.all([
    db().query(`select card_price_cents as "cardPrice" from settings where id = 1`),
    db().query(
      `select p.id, p.name, p.balance_cents as balance, p.auto_mark as "autoMark", p.is_host as "isHost",
              coalesce((select sum(t.amount_cents) from transactions t
                 where t.player_id = p.id and t.round_id = $1 and t.type = 'premio'), 0)::int as prizes
         from players p where p.deleted_at is null order by p.name_key`,
      [round.id],
    ),
    db().query(`select ${CARD_COLUMNS} from cards where round_id = $1 order by id`, [round.id]),
    roundClaims(db(), round.id),
  ]);
  return {
    round,
    cardPrice: settings.rows[0].cardPrice,
    players: players.rows.map((p) => ({
      ...p,
      cards: cards.rows
        .filter((c) => c.playerId === p.id)
        .map(({ playerId, ...card }) => ({ ...card, marks: marksOf(card, p.autoMark, round.draws) })),
    })),
    ...results,
  };
}

export async function getPlayerState(playerId: string): Promise<PlayerState | null> {
  const [round, info] = await Promise.all([
    openRound(db()),
    db().query(
      `select p.name, p.balance_cents as balance, p.auto_mark as "autoMark",
              (select card_price_cents from settings where id = 1) as "cardPrice",
              (select count(*)::int from cards where player_id = p.id) as cards,
              (select count(distinct round_id)::int from cards where player_id = p.id) as rounds
         from players p where p.id = $1 and p.deleted_at is null`,
      [playerId],
    ),
  ]);
  const player = info.rows[0];
  if (!player) return null;
  const [cards, prizes, { wins, claims }] = await Promise.all([
    db().query(`select ${CARD_COLUMNS} from cards where round_id = $1 and player_id = $2 order by id`, [
      round.id,
      playerId,
    ]),
    db().query(
      `select coalesce(sum(amount_cents), 0)::int as total from transactions
        where round_id = $1 and player_id = $2 and type = 'premio'`,
      [round.id, playerId],
    ),
    roundClaims(db(), round.id),
  ]);
  return {
    name: player.name,
    balance: player.balance,
    autoMark: player.autoMark,
    cardPrice: player.cardPrice,
    round,
    cards: cards.rows.map(({ playerId: _, ...card }) => ({
      ...card,
      marks: marksOf(card, player.autoMark, round.draws),
    })),
    prizes: prizes.rows[0].total,
    wins,
    claims: claims.filter((c) => c.playerId === playerId),
    stats: { rounds: player.rounds, cards: player.cards },
  };
}

export async function findPlayerByName(name: string): Promise<string | null> {
  const { rows } = await db().query(
    "select id from players where name_key = $1 and deleted_at is null",
    [nameKey(name)],
  );
  return rows[0]?.id ?? null;
}

// ---------- Jogador ----------

export function buyCards(playerId: string, input: { quantity: number; price: number; roundId: number }) {
  const { quantity, price, roundId } = input;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CARDS_PER_PURCHASE) {
    throw new GameError(`Escolha de 1 a ${MAX_CARDS_PER_PURCHASE} cartelas.`);
  }
  return mutate(async (tx, { cardPrice }) => {
    const round = await expectRound(tx, roundId);
    if (round.draws.length > 0) throw new GameError("O sorteio já começou. Aguarde a próxima rodada.");
    if (price !== cardPrice) {
      throw new GameError(`O preço da cartela mudou para ${money(cardPrice)}. Confira e compre de novo.`);
    }
    await moveBalance(tx, { playerId, roundId, type: "compra", amount: -cardPrice * quantity });
    const cards = Array.from({ length: quantity }, () => generateCard(randomInt));
    await tx.query(
      `insert into cards (round_id, player_id, numbers, price_cents)
       select $1, $2, c.numbers, $3 from jsonb_to_recordset($4::jsonb) as c (numbers smallint[])`,
      [roundId, playerId, cardPrice, JSON.stringify(cards.map((numbers) => ({ numbers })))],
    );
  });
}

/** Devolve cartelas antes do primeiro número, pelo preço que foi pago em cada uma. */
export function sellCards(playerId: string, roundId: number, cardIds: number[]) {
  const ids = [...new Set(cardIds)];
  if (!ids.length || !ids.every((id) => Number.isInteger(id) && id > 0 && id < 2 ** 31)) {
    throw new GameError("Escolha a cartela para vender.");
  }
  return mutate(async (tx) => {
    const round = await expectRound(tx, roundId);
    if (round.draws.length > 0) throw new GameError("O sorteio já começou. Não dá mais para vender cartelas.");
    const { rows } = await tx.query(
      "delete from cards where id = any($1::int[]) and player_id = $2 and round_id = $3 returning price_cents as price",
      [ids, playerId, roundId],
    );
    if (rows.length !== ids.length) throw new GameError("Cartela não encontrada. Confira a tela.");
    const amount = rows.reduce((sum, card) => sum + card.price, 0);
    await moveBalance(tx, { playerId, roundId, type: "venda", amount });
    return { sold: rows.length, amount };
  });
}

/** Marca números já sorteados. Devolve os que ainda não saíram, que ficam sem marcar. */
export function markNumbers(playerId: string, roundId: number, marks: { cardId: number; number: number }[]) {
  return mutate(async (tx) => {
    const { draws } = await expectRound(tx, roundId);
    for (const { cardId, number } of marks.filter((m) => draws.includes(m.number))) {
      await tx.query(
        `update cards set marks = marks || $4::smallint
          where id = $1 and player_id = $2 and round_id = $3
            and $4::smallint = any(numbers) and not $4::smallint = any(marks)`,
        [cardId, playerId, roundId, number],
      );
    }
    return [...new Set(marks.map((m) => m.number))].filter((n) => !draws.includes(n));
  });
}

async function winsOf(tx: Db, cardId: number, kind: Kind): Promise<number> {
  const { rows } = await tx.query(
    "select count(*)::int as total from claims where card_id = $1 and kind = $2 and status = 'ganhou'",
    [cardId, kind],
  );
  return rows[0].total;
}

/** O jogador avisa que completou. Só entra na fila: quem pausa e confere é o organizador. */
export function claimWin(playerId: string, input: { roundId: number; cardId: number; kind: Kind }) {
  const { roundId, cardId, kind } = input;
  return mutate(async (tx) => {
    const round = await expectRound(tx, roundId);
    const { rows } = await tx.query(
      `select c.numbers, c.marks, p.auto_mark as "autoMark" from cards c join players p on p.id = c.player_id
        where c.id = $1 and c.player_id = $2 and c.round_id = $3`,
      [cardId, playerId, roundId],
    );
    if (!rows[0]) throw new GameError("Cartela não encontrada.");
    const result = evaluateCard(rows[0].numbers, marksOf(rows[0], rows[0].autoMark, round.draws));
    if (!canWin(result, kind, await winsOf(tx, cardId, kind))) {
      throw new GameError(
        kind === "linha" ? "Marque uma linha inteira antes de avisar." : "Marque a cartela toda antes de avisar.",
      );
    }
    const { wins } = await roundClaims(tx, roundId);
    if (wins.filter((w) => w.kind === kind).length >= (kind === "linha" ? round.lineGoal : round.fullGoal)) {
      throw new GameError(kind === "linha" ? "As linhas desta rodada já saíram." : "As cheias desta rodada já saíram.");
    }
    await tx.query(
      `insert into claims (round_id, card_id, kind, ball) values ($1, $2, $3, $4)
       on conflict (card_id, kind) where status = 'aberto' do nothing`,
      [roundId, cardId, kind, round.draws.length],
    );
  });
}

// ---------- Admin ----------

function validName(name: string) {
  const clean = cleanName(name);
  if (!clean || clean.length > 40) throw new GameError("Digite um nome de até 40 letras.");
  return clean;
}

export function createPlayer(rawName: string, balance: number) {
  const name = validName(rawName);
  return mutate(async (tx) => {
    const round = await openRound(tx);
    const { rows } = await tx.query(
      "insert into players (name, name_key, balance_cents) values ($1, $2, $3) returning id",
      [name, nameKey(name), balance],
    );
    await record(tx, { playerId: rows[0].id, roundId: round.id, type: "saldo_inicial", amount: balance });
    return name;
  });
}

export function renamePlayer(playerId: string, rawName: string) {
  const name = validName(rawName);
  return mutate(async (tx) => {
    const { rowCount } = await tx.query(
      "update players set name = $2, name_key = $3 where id = $1 and deleted_at is null",
      [playerId, name, nameKey(name)],
    );
    if (!rowCount) throw new GameError("Jogador não encontrado.");
    return name;
  });
}

export function deletePlayer(playerId: string) {
  return mutate(async (tx) => {
    const { rows } = await tx.query(
      "update players set deleted_at = now() where id = $1 and deleted_at is null returning name",
      [playerId],
    );
    if (!rows[0]) throw new GameError("Jogador não encontrado.");
    return rows[0].name as string;
  });
}

/** Ajusta o saldo de um jogador, ou de todos quando `playerId` é null. Ou muda tudo, ou nada. */
export function adjustBalance(playerId: string | null, mode: BalanceMode, amount: number) {
  if (!amount && mode !== "definir") throw new GameError("Digite um valor maior que zero.");
  return mutate(async (tx) => {
    const round = await openRound(tx);
    const { rows } = await tx.query(
      `select id, name, balance_cents as balance from players
        where deleted_at is null and ($1::uuid is null or id = $1) order by name_key`,
      [playerId],
    );
    if (!rows.length) throw new GameError(playerId ? "Jogador não encontrado." : "Nenhum jogador cadastrado.");
    for (const p of rows) {
      const change = mode === "definir" ? amount - p.balance : mode === "adicionar" ? amount : -amount;
      if (p.balance + change < 0) {
        throw new GameError(`${p.name} só tem ${money(p.balance)}. Nenhum saldo foi alterado.`);
      }
      if (change) await moveBalance(tx, { playerId: p.id, roundId: round.id, type: "ajuste", amount: change });
      p.balance += change;
    }
    return rows as { id: string; name: string; balance: number }[];
  });
}

/** Liga ou desliga a marcação automática. Ao desligar, o que já estava marcado continua. */
export function setAutoMark(playerId: string, autoMark: boolean) {
  return mutate(async (tx) => {
    const round = await openRound(tx);
    const { rows } = await tx.query(
      `select name, auto_mark as "autoMark", is_host as "isHost" from players where id = $1 and deleted_at is null`,
      [playerId],
    );
    if (!rows[0]) throw new GameError("Jogador não encontrado.");
    if (rows[0].isHost && !autoMark) throw new GameError("As cartelas do organizador sempre marcam sozinhas.");
    if (rows[0].autoMark && !autoMark) {
      await tx.query(
        `update cards c set marks = array(select d.number from draws d
            where d.round_id = c.round_id and d.number = any(c.numbers) order by d.position)
          where c.player_id = $1 and c.round_id = $2`,
        [playerId, round.id],
      );
    }
    await tx.query("update players set auto_mark = $2 where id = $1", [playerId, autoMark]);
    return rows[0].name as string;
  });
}

/** O organizador entra no jogo: usa o jogador com esse nome, somando `amount` ao saldo, ou cadastra um novo. */
export function joinAsHost(rawName: string, amount = 0) {
  const name = validName(rawName);
  return mutate(async (tx) => {
    const round = await openRound(tx);
    const { rowCount } = await tx.query("select 1 from players where is_host and deleted_at is null");
    if (rowCount) throw new GameError("Você já está jogando. Confira a tela.");
    const linked = await tx.query(
      `update players set is_host = true, auto_mark = true
        where name_key = $1 and deleted_at is null returning id, name`,
      [nameKey(name)],
    );
    if (linked.rows[0]) {
      const { id, name } = linked.rows[0] as { id: string; name: string };
      if (amount) await moveBalance(tx, { playerId: id, roundId: round.id, type: "ajuste", amount });
      return name;
    }
    const { rows } = await tx.query(
      `insert into players (name, name_key, balance_cents, is_host, auto_mark)
       values ($1, $2, $3, true, true) returning id`,
      [name, nameKey(name), amount],
    );
    await record(tx, { playerId: rows[0].id, roundId: round.id, type: "saldo_inicial", amount });
    return name;
  });
}

/** O jogador continua cadastrado, com saldo e cartelas; só sai do painel. */
export const leaveAsHost = () => mutate((tx) => tx.query("update players set is_host = false where is_host"));

export async function findHost(): Promise<string | null> {
  const { rows } = await db().query("select id from players where is_host and deleted_at is null");
  return rows[0]?.id ?? null;
}

export function setCardPrice(price: number) {
  if (price < 1) throw new GameError("O preço deve ser maior que zero.");
  return mutate((tx) => tx.query("update settings set card_price_cents = $1 where id = 1", [price]));
}

/** `drawn` é quantas bolas a tela mostrava: dois toques seguidos não sorteiam duas vezes. */
export function drawNumber(roundId: number, drawn: number) {
  return mutate(async (tx) => {
    const { draws, paused } = await expectRound(tx, roundId);
    if (paused) throw new GameError("O jogo está pausado. Toque em Continuar para sortear.");
    if (draws.length !== drawn) throw new GameError("Outro número acabou de sair. Confira a tela.");
    const out = new Set(draws);
    const left = Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter((n) => !out.has(n));
    if (left.length === 0) throw new GameError("Todos os 75 números já saíram.");
    const number = left[randomInt(left.length)]!;
    await tx.query("insert into draws (round_id, position, number) values ($1, $2, $3)", [
      roundId,
      draws.length + 1,
      number,
    ]);
    return number;
  });
}

export function setPaused(roundId: number, paused: boolean) {
  return mutate(async (tx) => {
    await expectRound(tx, roundId);
    await tx.query("update rounds set paused = $2 where id = $1", [roundId, paused]);
  });
}

export function setGoals(roundId: number, lines: number, fulls: number) {
  if (![lines, fulls].every((n) => Number.isInteger(n) && n >= 0 && n <= MAX_GOAL)) {
    throw new GameError(`Escolha de 0 a ${MAX_GOAL}.`);
  }
  if (lines + fulls === 0) throw new GameError("A rodada precisa valer pelo menos uma linha ou uma cheia.");
  return mutate(async (tx) => {
    await expectRound(tx, roundId);
    await tx.query("update rounds set line_goal = $2, full_goal = $3 where id = $1", [roundId, lines, fulls]);
  });
}

/**
 * O organizador marca quem ganhou. Vale o que foi sorteado, mesmo que o jogador
 * tenha esquecido de marcar ou avisado só de boca. Não trava na quantidade
 * combinada de linhas e cheias, para permitir empate.
 */
export function confirmWin(input: { roundId: number; cardId: number; kind: Kind; amount: number }) {
  const { roundId, cardId, kind, amount } = input;
  return mutate(async (tx) => {
    const { draws } = await expectRound(tx, roundId);
    const { rows } = await tx.query(
      `select c.numbers, p.id as "playerId", p.name from cards c join players p on p.id = c.player_id
        where c.id = $1 and c.round_id = $2 and p.deleted_at is null`,
      [cardId, roundId],
    );
    if (!rows[0]) throw new GameError("Cartela não encontrada.");
    const { numbers, playerId, name } = rows[0] as { numbers: number[]; playerId: string; name: string };
    if (!canWin(evaluateCard(numbers, draws), kind, await winsOf(tx, cardId, kind))) {
      throw new GameError(`Não confere: esta cartela não tem ${kind === "linha" ? "linha nova completa" : "cheia"}.`);
    }
    const { rowCount } = await tx.query(
      "update claims set status = 'ganhou' where card_id = $1 and kind = $2 and status = 'aberto'",
      [cardId, kind],
    );
    if (!rowCount) {
      await tx.query("insert into claims (round_id, card_id, kind, status, ball) values ($1, $2, $3, 'ganhou', $4)", [
        roundId,
        cardId,
        kind,
        draws.length,
      ]);
    }
    if (amount > 0) await moveBalance(tx, { playerId, roundId, type: "premio", amount });
    return name;
  });
}

export function rejectClaim(roundId: number, claimId: number) {
  return mutate(async (tx) => {
    await expectRound(tx, roundId);
    const { rowCount } = await tx.query(
      "update claims set status = 'recusado' where id = $1 and round_id = $2 and status = 'aberto'",
      [claimId, roundId],
    );
    if (!rowCount) throw new GameError("Este aviso já foi conferido.");
  });
}

/** Fecha a rodada e abre a próxima. Nada é apagado: a tela só passa a olhar a rodada nova. */
export function endRound(roundId: number) {
  return mutate(async (tx) => {
    const round = await expectRound(tx, roundId);
    const { rowCount } = await tx.query("select 1 from cards where round_id = $1 limit 1", [roundId]);
    if (!rowCount && round.draws.length === 0) {
      throw new GameError("Esta rodada ainda não tem cartelas nem números.");
    }
    await tx.query("update rounds set ended_at = now() where id = $1", [roundId]);
    await tx.query("insert into rounds (number, line_goal, full_goal) values ($1, $2, $3)", [
      round.number + 1,
      round.lineGoal,
      round.fullGoal,
    ]);
    return round.number + 1;
  });
}
