// Usa um banco de testes, que é APAGADO: TEST_DATABASE_URL=... npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import { exportBackup, parseBackup, restoreBackup } from "../app/server/backup.server.ts";
import { db } from "../app/server/db.server.ts";
import * as game from "../app/server/game.server.ts";
import { movements, playerTotals, roundHistory } from "../app/server/history.server.ts";

const url = process.env.TEST_DATABASE_URL;
const options = { skip: url ? false : "defina TEST_DATABASE_URL" };
process.env.DATABASE_URL = url;

const rejects = (promise: Promise<unknown>, message: RegExp) =>
  assert.rejects(promise, (e) => e instanceof game.GameError && message.test(e.message));

async function player(name: string, balance: number) {
  await game.createPlayer(name, balance);
  return (await game.findPlayerByName(name))!;
}
const buy = async (id: string, quantity = 1) => {
  const { round, cardPrice } = await game.getAdminState();
  return game.buyCards(id, { quantity, price: cardPrice, roundId: round.id });
};
const draw = async () => {
  const { round } = await game.getAdminState();
  return game.drawNumber(round.id, round.draws.length);
};
const state = async (id: string) => (await game.getPlayerState(id))!;

if (url) {
  before(async () => {
    await db().query("drop schema public cascade; create schema public");
    await db().query(await readFile("db/schema.sql", "utf8"));
  });
  beforeEach(async () => {
    await db().query(`truncate transactions, cards, draws, rounds, players restart identity;
      insert into rounds (number) values (1); update settings set card_price_cents = 200`);
  });
  after(() => db().end());
}

test("nome é único sem diferenciar maiúsculas e volta a ficar livre após exclusão", options, async () => {
  const id = await player("Vó Lúcia", 0);
  await rejects(game.createPlayer("VÓ LÚCIA", 0), /Já existe/);
  assert.equal(await game.findPlayerByName("vó lúcia"), id);
  await game.deletePlayer(id);
  assert.equal(await game.findPlayerByName("vó lúcia"), null);
  assert.equal(await game.getPlayerState(id), null);
  await game.createPlayer("vó lúcia", 0);
});

test("compras simultâneas nunca deixam o saldo negativo", options, async () => {
  const id = await player("Ana", 1000);
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => buy(id)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 5);
  const s = await state(id);
  assert.deepEqual([s.balance, s.cards.length], [0, 5]);
});

test("compra é bloqueada sem saldo, com preço antigo, quantidade inválida ou sorteio iniciado", options, async () => {
  const id = await player("Ana", 500);
  await rejects(buy(id, 3), /Saldo insuficiente/);
  await rejects(game.buyCards(id, { quantity: 1, price: 100, roundId: 1 }), /preço/);
  for (const q of [0, -1, 1.5, 21, NaN]) assert.throws(() => game.buyCards(id, { quantity: q, price: 200, roundId: 1 }));
  await buy(id);
  await draw();
  await rejects(buy(id), /já começou/);
  assert.equal((await state(id)).balance, 300);
});

test("sorteio vai até 75 sem repetir, e toques simultâneos sorteiam um só", options, async () => {
  const taps = await Promise.allSettled([1, 2, 3].map(() => game.drawNumber(1, 0)));
  assert.equal(taps.filter((r) => r.status === "fulfilled").length, 1);
  for (let i = 1; i < 75; i++) await draw();
  const { round } = await game.getAdminState();
  assert.deepEqual([...round.draws].sort((a, b) => a - b), Array.from({ length: 75 }, (_, i) => i + 1));
  await rejects(draw(), /Todos os 75/);
});

test("prêmio só para quem fez linha; fim da rodada mantém saldo e histórico", options, async () => {
  const ana = await player("Ana", 1000);
  const beto = await player("Beto", 1000);
  await buy(ana, 2);
  await rejects(game.payPrize(ana, 1, 500), /ainda não fez/);
  for (let i = 0; i < 75; i++) await draw();
  await rejects(game.payPrize(beto, 1, 500), /ainda não fez/);
  await game.payPrize(ana, 1, 500);
  await rejects(game.adjustBalance(beto, -1001), /Saldo insuficiente/);
  await game.adjustBalance(beto, -100);

  await game.endRound(1);
  await rejects(game.endRound(1), /já terminou/);
  await rejects(game.drawNumber(1, 75), /já terminou/);

  const s = await state(ana);
  assert.deepEqual([s.balance, s.cards, s.round.draws, s.round.number], [1100, [], [], 2]);
  assert.deepEqual(s.stats, { rounds: 1, cards: 2 });

  const totals = await playerTotals();
  assert.deepEqual(totals.map((t) => [t.name, t.rounds, t.cards, t.spent, t.won]), [
    ["Ana", 1, 2, 400, 500],
    ["Beto", 0, 0, 0, 0],
  ]);
  const { rounds } = await roundHistory(1e9);
  assert.equal(rounds[1]!.draws.length, 75);
  assert.deepEqual(rounds[1]!.cards, [{ name: "Ana", cards: 2, spent: 400 }]);
  assert.deepEqual(rounds[1]!.prizes, [{ name: "Ana", amount: 500 }]);
  assert.deepEqual((await movements(1e9)).list.map((m) => m.type).sort(), [
    "ajuste", "compra", "premio", "saldo_inicial", "saldo_inicial",
  ]);
});

test("backup restaura tudo igual e o jogo continua", options, async () => {
  const ana = await player("Ana", 1000);
  await buy(ana, 2);
  await draw();
  await game.endRound(1);
  await buy(ana);
  const backup = await exportBackup();
  const before = await state(ana);

  await game.adjustBalance(ana, 5000);
  await player("Intruso", 100);
  await restoreBackup(parseBackup(JSON.stringify(backup)));

  assert.deepEqual(await state(ana), before);
  assert.deepEqual({ ...(await exportBackup()), exportedAt: "" }, { ...backup, exportedAt: "" });
  await buy(ana);
  await draw();
  await game.endRound(before.round.id);
});

test("backup adulterado é recusado", options, async () => {
  const ana = await player("Ana", 1000);
  await buy(ana);
  const good = await exportBackup();
  const bad = (change: (b: typeof good) => void) => {
    const copy = structuredClone(good);
    change(copy);
    return () => parseBackup(JSON.stringify(copy));
  };
  assert.throws(() => parseBackup("oi"), /não é um db.json/);
  assert.throws(() => parseBackup("{}"), /recusado/);
  assert.throws(bad((b) => (b.players[0]!.balance_cents = 999999)), /não bate/);
  assert.throws(bad((b) => (b.cards[0]!.numbers[0] = 75)), /cartela inválida/);
  assert.throws(bad((b) => (b.rounds[0]!.ended_at = b.exportedAt)), /rodada atual/);
  assert.throws(bad((b) => (b.cards[0]!.player_id = crypto.randomUUID())), /não existem/);
});
