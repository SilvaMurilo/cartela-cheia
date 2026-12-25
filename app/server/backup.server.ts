import { z } from "zod";
import { CARD_SIZE, isValidCard } from "../lib/bingo.ts";
import { nameKey } from "../lib/format.ts";
import { transaction } from "./db.server.ts";
import { GameError, mutate } from "./game.server.ts";

const id = z.int().positive();
const cents = z.int().min(-1_000_000_000).max(1_000_000_000);
const goal = z.int().min(0).max(20);
const date = z.iso.datetime({ offset: true });

const backupSchema = z
  .object({
    app: z.literal("cartela-cheia"),
    version: z.literal(1),
    exportedAt: date,
    currentRound: id,
    settings: z.object({ card_price_cents: cents.positive() }),
    players: z.array(
      z.object({
        id: z.uuid(),
        name: z.string().trim().min(1).max(40),
        balance_cents: cents.min(0),
        created_at: date,
        deleted_at: date.nullable(),
        // Os campos com valor padrão não existiam nos primeiros backups.
        auto_mark: z.boolean().default(false),
        is_host: z.boolean().default(false),
      }),
    ),
    rounds: z
      .array(
        z.object({
          id,
          number: id,
          started_at: date,
          ended_at: date.nullable(),
          line_goal: goal.default(1),
          full_goal: goal.default(1),
          paused: z.boolean().default(false),
        }),
      )
      .min(1),
    draws: z.array(
      z.object({
        round_id: id,
        position: z.int().min(1).max(75),
        number: z.int().min(1).max(75),
        drawn_at: date,
      }),
    ),
    cards: z.array(
      z.object({
        id,
        round_id: id,
        player_id: z.uuid(),
        numbers: z.array(z.int()).refine(isValidCard, "cartela inválida"),
        price_cents: cents.positive(),
        purchased_at: date,
        marks: z.array(z.int().min(1).max(75)).max(CARD_SIZE).default([]),
      }),
    ),
    claims: z
      .array(
        z.object({
          id,
          round_id: id,
          card_id: id,
          kind: z.enum(["linha", "cheia"]),
          status: z.enum(["aberto", "ganhou", "recusado"]),
          ball: z.int().min(1).max(75),
          created_at: date,
        }),
      )
      .default([]),
    transactions: z.array(
      z.object({
        id,
        player_id: z.uuid(),
        round_id: id,
        type: z.enum(["saldo_inicial", "ajuste", "compra", "venda", "premio"]),
        amount_cents: cents,
        created_at: date,
      }),
    ),
  })
  .superRefine((b, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: "custom", message });
    const unique = (values: unknown[]) => new Set(values).size === values.length;

    const players = new Set(b.players.map((p) => p.id));
    const rounds = new Set(b.rounds.map((r) => r.id));
    const open = b.rounds.filter((r) => r.ended_at === null);

    if (players.size !== b.players.length) fail("jogadores repetidos");
    if (!unique(b.players.filter((p) => !p.deleted_at).map((p) => nameKey(p.name))))
      fail("nomes de jogadores repetidos");
    if (rounds.size !== b.rounds.length || !unique(b.rounds.map((r) => r.number)))
      fail("rodadas repetidas");
    if (open.length !== 1 || open[0]!.number !== b.currentRound)
      fail("a rodada atual não confere");
    if (b.rounds.some((r) => r.number > b.currentRound)) fail("há rodadas depois da atual");
    if (!unique(b.cards.map((c) => c.id))) fail("cartelas repetidas");
    if (!unique(b.transactions.map((t) => t.id))) fail("movimentações repetidas");
    if (![...b.draws, ...b.cards, ...b.transactions].every((x) => rounds.has(x.round_id)))
      fail("há registros de rodadas que não existem");
    if (![...b.cards, ...b.transactions].every((x) => players.has(x.player_id)))
      fail("há registros de jogadores que não existem");

    if (b.players.filter((p) => p.is_host && !p.deleted_at).length > 1) fail("há mais de um organizador jogando");

    const cards = new Map(b.cards.map((c) => [c.id, c]));
    if (b.cards.some((c) => !c.marks.every((n) => c.numbers.includes(n)))) fail("números marcados fora da cartela");
    if (!unique(b.claims.map((c) => c.id))) fail("avisos repetidos");
    if (b.claims.some((c) => cards.get(c.card_id)?.round_id !== c.round_id))
      fail("há avisos de cartelas que não existem");
    if (!unique(b.claims.filter((c) => c.status === "aberto").map((c) => `${c.card_id}:${c.kind}`)))
      fail("avisos repetidos");

    const drawn = new Map<number, { numbers: Set<number>; positions: Set<number>; total: number }>();
    for (const d of b.draws) {
      const r = drawn.get(d.round_id) ?? { numbers: new Set(), positions: new Set(), total: 0 };
      r.numbers.add(d.number);
      r.positions.add(d.position);
      r.total++;
      drawn.set(d.round_id, r);
    }
    for (const r of drawn.values()) {
      if (r.numbers.size !== r.total || r.positions.size !== r.total || Math.max(...r.positions) !== r.total)
        fail("números sorteados repetidos ou fora de ordem");
    }

    const sums = new Map<string, number>();
    for (const t of b.transactions) sums.set(t.player_id, (sums.get(t.player_id) ?? 0) + t.amount_cents);
    const wrong = b.players.find((p) => (sums.get(p.id) ?? 0) !== p.balance_cents);
    if (wrong) fail(`o saldo de ${wrong.name} não bate com o histórico`);
  });

export type Backup = z.infer<typeof backupSchema>;

export function exportBackup(): Promise<Backup> {
  return transaction(async (tx) => {
    const { rows } = await tx.query(`
      select json_build_object(
        'app', 'cartela-cheia',
        'version', 1,
        'exportedAt', now(),
        'currentRound', (select number from rounds where ended_at is null),
        'settings', (select json_build_object('card_price_cents', card_price_cents) from settings where id = 1),
        'players', (select coalesce(json_agg(json_build_object('id', id, 'name', name, 'balance_cents', balance_cents,
            'created_at', created_at, 'deleted_at', deleted_at,
            'auto_mark', auto_mark, 'is_host', is_host) order by created_at), '[]') from players),
        'rounds', (select coalesce(json_agg(r order by id), '[]') from rounds r),
        'draws', (select coalesce(json_agg(d order by round_id, position), '[]') from draws d),
        'cards', (select coalesce(json_agg(c order by id), '[]') from cards c),
        'claims', (select coalesce(json_agg(cl order by id), '[]') from claims cl),
        'transactions', (select coalesce(json_agg(t order by id), '[]') from transactions t)
      ) as backup`);
    return rows[0].backup;
  }, "repeatable read");
}

export function parseBackup(text: string): Backup {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new GameError("Este arquivo não é um db.json válido.");
  }
  const result = backupSchema.safeParse(json);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    const where = issue.path.length ? ` (${issue.path.join(".")})` : "";
    const why = issue.code === "custom" ? issue.message : "formato inesperado";
    throw new GameError(`Backup recusado: ${why}${where}. Nada foi alterado.`);
  }
  return result.data;
}

export const summarize = (b: Backup) => ({
  exportedAt: b.exportedAt,
  players: b.players.filter((p) => !p.deleted_at).length,
  currentRound: b.currentRound,
  cards: b.cards.length,
});

export type BackupSummary = ReturnType<typeof summarize>;

/** Substitui todos os dados em uma única transação: ou troca tudo, ou nada muda. */
export function restoreBackup(b: Backup) {
  return mutate(async (tx) => {
    for (const table of ["transactions", "claims", "cards", "draws", "rounds", "players"]) {
      await tx.query(`delete from ${table}`);
    }
    await tx.query("update settings set card_price_cents = $1 where id = 1", [b.settings.card_price_cents]);

    const insert = (table: string, columns: string, rows: unknown[]) => {
      const names = columns.split(",").map((c) => c.trim().split(" ")[0]).join(", ");
      return tx.query(
        `insert into ${table} (${names}) select ${names} from jsonb_to_recordset($1::jsonb) as x (${columns})`,
        [JSON.stringify(rows)],
      );
    };
    await insert(
      "players",
      "id uuid, name text, name_key text, balance_cents int, created_at timestamptz, deleted_at timestamptz, auto_mark boolean, is_host boolean",
      b.players.map((p) => ({ ...p, name_key: nameKey(p.name) })),
    );
    await insert(
      "rounds",
      "id int, number int, started_at timestamptz, ended_at timestamptz, line_goal smallint, full_goal smallint, paused boolean",
      b.rounds,
    );
    await insert("draws", "round_id int, position smallint, number smallint, drawn_at timestamptz", b.draws);
    await insert(
      "cards",
      "id int, round_id int, player_id uuid, numbers smallint[], price_cents int, purchased_at timestamptz, marks smallint[]",
      b.cards,
    );
    await insert(
      "claims",
      "id int, round_id int, card_id int, kind text, status text, ball smallint, created_at timestamptz",
      b.claims,
    );
    await insert(
      "transactions",
      "id int, player_id uuid, round_id int, type text, amount_cents int, created_at timestamptz",
      b.transactions,
    );
    for (const table of ["rounds", "cards", "claims", "transactions"]) {
      await tx.query(
        `select setval(pg_get_serial_sequence('${table}', 'id'), coalesce(max(id), 0) + 1, false) from ${table}`,
      );
    }
  });
}
