import { randomInt } from "node:crypto";
import { evaluateCard, generateCard, MAX_NUMBER } from "../lib/bingo.ts";
import { cleanName, money, nameKey } from "../lib/format.ts";
import type { AdminState, Card, PlayerState, RoundInfo, TransactionType } from "../lib/types.ts";
import { db, transaction, type Db } from "./db.server.ts";

/** Erro de regra do jogo, com mensagem pronta para mostrar na tela. */
export class GameError extends Error {}

export const MAX_CARDS_PER_PURCHASE = 20;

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
    `select r.id, r.number,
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

export async function getAdminState(): Promise<AdminState> {
  const round = await openRound(db());
  const [settings, players, cards] = await Promise.all([
    db().query(`select card_price_cents as "cardPrice" from settings where id = 1`),
    db().query(
      `select p.id, p.name, p.balance_cents as balance,
              coalesce((select sum(t.amount_cents) from transactions t
                 where t.player_id = p.id and t.round_id = $1 and t.type = 'premio'), 0)::int as prizes
         from players p where p.deleted_at is null order by p.name_key`,
      [round.id],
    ),
    db().query(`select id, player_id, numbers from cards where round_id = $1 order by id`, [
      round.id,
    ]),
  ]);
  const byPlayer = new Map<string, Card[]>();
  for (const { player_id, ...card } of cards.rows) {
    const list = byPlayer.get(player_id);
    if (list) list.push(card);
    else byPlayer.set(player_id, [card]);
  }
  return {
    round,
    cardPrice: settings.rows[0].cardPrice,
    players: players.rows.map((p) => ({ ...p, cards: byPlayer.get(p.id) ?? [] })),
  };
}

export async function getPlayerState(playerId: string): Promise<PlayerState | null> {
  const [round, info] = await Promise.all([
    openRound(db()),
    db().query(
      `select p.name, p.balance_cents as balance,
              (select card_price_cents from settings where id = 1) as "cardPrice",
              (select count(*)::int from cards where player_id = p.id) as cards,
              (select count(distinct round_id)::int from cards where player_id = p.id) as rounds
         from players p where p.id = $1 and p.deleted_at is null`,
      [playerId],
    ),
  ]);
  const player = info.rows[0];
  if (!player) return null;
  const [cards, prizes] = await Promise.all([
    db().query("select id, numbers from cards where round_id = $1 and player_id = $2 order by id", [
      round.id,
      playerId,
    ]),
    db().query(
      `select coalesce(sum(amount_cents), 0)::int as total from transactions
        where round_id = $1 and player_id = $2 and type = 'premio'`,
      [round.id, playerId],
    ),
  ]);
  return {
    name: player.name,
    balance: player.balance,
    cardPrice: player.cardPrice,
    round,
    cards: cards.rows,
    prizes: prizes.rows[0].total,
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

export function adjustBalance(playerId: string, amount: number) {
  if (!amount) throw new GameError("Digite um valor maior que zero.");
  return mutate(async (tx) => {
    const round = await openRound(tx);
    return moveBalance(tx, { playerId, roundId: round.id, type: "ajuste", amount });
  });
}

export function setCardPrice(price: number) {
  if (price < 1) throw new GameError("O preço deve ser maior que zero.");
  return mutate((tx) => tx.query("update settings set card_price_cents = $1 where id = 1", [price]));
}

/** `drawn` é quantas bolas a tela mostrava: dois toques seguidos não sorteiam duas vezes. */
export function drawNumber(roundId: number, drawn: number) {
  return mutate(async (tx) => {
    const { draws } = await expectRound(tx, roundId);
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

export function payPrize(playerId: string, roundId: number, amount: number) {
  if (amount < 1) throw new GameError("Digite um valor maior que zero.");
  return mutate(async (tx) => {
    const { draws } = await expectRound(tx, roundId);
    const { rows } = await tx.query(
      "select numbers from cards where round_id = $1 and player_id = $2",
      [roundId, playerId],
    );
    if (!rows.some((card) => evaluateCard(card.numbers, draws).lineAt !== null)) {
      throw new GameError("Este jogador ainda não fez linha nem bingo.");
    }
    return moveBalance(tx, { playerId, roundId, type: "premio", amount });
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
    await tx.query("insert into rounds (number) values ($1)", [round.number + 1]);
    return round.number + 1;
  });
}
