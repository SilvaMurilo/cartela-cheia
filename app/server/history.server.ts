import type { TransactionType } from "../lib/types.ts";
import { db } from "./db.server.ts";

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
const format = (date: Date | null) => (date ? dateTime.format(date) : null);

export type PlayerTotals = {
  id: string;
  name: string;
  deleted: boolean;
  balance: number;
  rounds: number;
  cards: number;
  spent: number;
  won: number;
};

export async function playerTotals(): Promise<PlayerTotals[]> {
  const { rows } = await db().query(
    `select p.id, p.name, p.deleted_at is not null as deleted, p.balance_cents as balance,
            coalesce(c.rounds, 0)::int as rounds, coalesce(c.cards, 0)::int as cards,
            coalesce(t.spent, 0)::float8 as spent, coalesce(t.won, 0)::float8 as won
       from players p
       left join (select player_id, count(*) as cards, count(distinct round_id) as rounds
                    from cards group by player_id) c on c.player_id = p.id
       left join (select player_id,
                         -sum(amount_cents) filter (where type = 'compra') as spent,
                         sum(amount_cents) filter (where type = 'premio') as won
                    from transactions group by player_id) t on t.player_id = p.id
      order by p.deleted_at is not null, p.name_key`,
  );
  return rows;
}

export type RoundHistory = {
  number: number;
  startedAt: string;
  endedAt: string | null;
  draws: number[];
  cards: { name: string; cards: number; spent: number }[];
  prizes: { name: string; amount: number }[];
};

/** Rodadas da mais nova para a mais antiga, em páginas. `before` é um número de rodada. */
export async function roundHistory(before: number, size = 20) {
  const { rows } = await db().query(
    `select r.number, r.started_at, r.ended_at,
            coalesce((select json_agg(d.number order by d.position)
                        from draws d where d.round_id = r.id), '[]') as draws,
            coalesce((select json_agg(x order by x.name) from (
                select p.name, count(*)::int as cards, sum(c.price_cents) as spent
                  from cards c join players p on p.id = c.player_id
                 where c.round_id = r.id group by p.id) x), '[]') as cards,
            coalesce((select json_agg(json_build_object('name', p.name, 'amount', t.amount_cents) order by t.id)
                        from transactions t join players p on p.id = t.player_id
                       where t.round_id = r.id and t.type = 'premio'), '[]') as prizes
       from rounds r where r.number < $1 order by r.number desc limit $2`,
    [before, size + 1],
  );
  const rounds: RoundHistory[] = rows.slice(0, size).map(({ started_at, ended_at, ...round }) => ({
    ...round,
    startedAt: format(started_at)!,
    endedAt: format(ended_at),
  }));
  return { rounds, next: rows.length > size ? rounds.at(-1)!.number : null };
}

export type Movement = {
  id: number;
  name: string;
  type: TransactionType;
  amount: number;
  round: number;
  at: string;
};

export async function movements(before: number, size = 50) {
  const { rows } = await db().query(
    `select t.id, p.name, t.type, t.amount_cents as amount, r.number as round, t.created_at
       from transactions t join players p on p.id = t.player_id join rounds r on r.id = t.round_id
      where t.id < $1 order by t.id desc limit $2`,
    [before, size + 1],
  );
  const list: Movement[] = rows
    .slice(0, size)
    .map(({ created_at, ...row }) => ({ ...row, at: format(created_at)! }));
  return { list, next: rows.length > size ? list.at(-1)!.id : null };
}
