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
const markAll = async (id: string) => {
  const { round, cards } = await state(id);
  return game.markNumbers(id, round.id, cards.flatMap((c) => c.numbers.filter(Boolean).map((number) => ({ cardId: c.id, number }))));
};
const state = async (id: string) => (await game.getPlayerState(id))!;

if (url) {
  before(async () => {
    await db().query("drop schema public cascade; create schema public");
    await db().query(await readFile("db/schema.sql", "utf8"));
  });
  beforeEach(async () => {
    await db().query(`truncate claims, transactions, cards, draws, rounds, players restart identity;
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
  const card = (await state(ana)).cards[0]!.id;
  const win = () => game.confirmWin({ roundId: 1, cardId: card, kind: "cheia", amount: 500 });
  await rejects(win(), /Não confere/);
  for (let i = 0; i < 75; i++) await draw();
  assert.equal(await win(), "Ana");
  await rejects(win(), /Não confere/);
  await rejects(game.adjustBalance(beto, "remover", 1001), /só tem/);
  await game.adjustBalance(beto, "remover", 100);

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
  await game.joinAsHost("Beto");
  await buy(ana, 2);
  for (let i = 0; i < 75; i++) await draw();
  await markAll(ana);
  const [first, second] = (await state(ana)).cards;
  await game.claimWin(ana, { roundId: 1, cardId: first!.id, kind: "linha" });
  await game.confirmWin({ roundId: 1, cardId: second!.id, kind: "cheia", amount: 0 });
  await game.setPaused(1, true);
  const midRound = await state(ana);
  await restoreBackup(parseBackup(JSON.stringify(await exportBackup())));
  assert.deepEqual(await state(ana), midRound);

  await game.endRound(1);
  await buy(ana);
  const backup = await exportBackup();
  const before = await state(ana);

  await game.adjustBalance(ana, "adicionar", 5000);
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

test("backup antigo, sem os campos novos, ainda restaura", options, async () => {
  const ana = await player("Ana", 1000);
  await buy(ana);
  const old = structuredClone(await exportBackup()) as any;
  delete old.claims;
  for (const p of old.players) (delete p.auto_mark, delete p.is_host);
  for (const r of old.rounds) (delete r.line_goal, delete r.full_goal, delete r.paused);
  for (const c of old.cards) delete c.marks;
  await restoreBackup(parseBackup(JSON.stringify(old)));
  const s = await state(ana);
  assert.deepEqual([s.balance, s.cards.length, s.cards[0]!.marks, s.autoMark, s.round.lineGoal], [800, 1, [], false, 1]);
});

test("rodar o schema de novo não perde dados", options, async () => {
  const ana = await player("Ana", 1000);
  await buy(ana);
  const before = await state(ana);
  await db().query(await readFile("db/schema.sql", "utf8"));
  assert.deepEqual(await state(ana), before);
});

test("por padrão o jogador marca à mão, só o que já saiu, e só na própria cartela", options, async () => {
  const ana = await player("Ana", 1000);
  const beto = await player("Beto", 1000);
  await buy(ana);
  for (let i = 0; i < 40; i++) await draw();
  const { cards, round } = await state(ana);
  const { id: cardId, numbers, marks } = cards[0]!;
  assert.deepEqual(marks, []);
  const out = numbers.filter((n) => round.draws.includes(n));
  const early = numbers.filter((n) => n && !round.draws.includes(n));

  await game.markNumbers(beto, 1, [{ cardId, number: out[0]! }]);
  assert.deepEqual((await state(ana)).cards[0]!.marks, []);
  const both = [out[0]!, out[0]!, early[0]!].map((number) => ({ cardId, number }));
  assert.deepEqual(await game.markNumbers(ana, 1, both), [early[0]]);
  assert.deepEqual((await state(ana)).cards[0]!.marks, [out[0]]);

  await game.setAutoMark(ana, true);
  assert.deepEqual((await state(ana)).cards[0]!.marks.toSorted(), out.toSorted());
  await game.setAutoMark(ana, false); // o que já estava marcado continua
  await draw();
  assert.deepEqual((await state(ana)).cards[0]!.marks.toSorted(), out.toSorted());
});

test("aviso exige marcar; organizador pausa, recusa ou confirma", options, async () => {
  const ana = await player("Ana", 1000);
  await buy(ana);
  for (let i = 0; i < 74; i++) await draw();
  const cardId = (await state(ana)).cards[0]!.id;
  const claim = (kind: "linha" | "cheia" = "linha") => game.claimWin(ana, { roundId: 1, cardId, kind });
  await rejects(claim(), /Marque uma linha/);
  await markAll(ana);
  await claim();
  await claim(); // tocar duas vezes não duplica
  let s = await game.getAdminState();
  assert.deepEqual([s.claims.length, s.claims[0]!.name, s.claims[0]!.ball, s.round.paused], [1, "Ana", 74, false]);

  await game.setPaused(1, true);
  await rejects(draw(), /pausado/);
  await game.rejectClaim(1, s.claims[0]!.id);
  await rejects(game.rejectClaim(1, s.claims[0]!.id), /já foi conferido/);
  await claim();
  await game.confirmWin({ roundId: 1, cardId, kind: "linha", amount: 300 });
  s = await game.getAdminState();
  assert.deepEqual([s.claims, s.wins.map((w) => [w.name, w.kind]), s.round.paused], [[], [["Ana", "linha"]], true]);
  assert.equal((await state(ana)).balance, 1100);

  await rejects(claim(), /linhas desta rodada já saíram/);
  await game.setGoals(1, 2, 1);
  await claim();
  await game.setPaused(1, false);
  await draw();
});

test("quantidade de linhas e cheias é validada e vale para a próxima rodada", options, async () => {
  for (const [l, f] of [[-1, 1], [21, 1], [0, 0], [1.5, 1]]) assert.throws(() => game.setGoals(1, l!, f!), game.GameError);
  await game.setGoals(1, 3, 2);
  await draw();
  await game.endRound(1);
  const { round } = await game.getAdminState();
  assert.deepEqual([round.number, round.lineGoal, round.fullGoal, round.paused], [2, 3, 2, false]);
});

test("venda devolve o preço pago, só antes do sorteio e só das próprias cartelas", options, async () => {
  const ana = await player("Ana", 1000);
  const beto = await player("Beto", 1000);
  await buy(ana, 2);
  await game.setCardPrice(500);
  await buy(ana);
  const ids = (await state(ana)).cards.map((c) => c.id);
  await rejects(game.sellCards(beto, 1, [ids[0]!]), /não encontrada/);
  await rejects(game.sellCards(ana, 1, [ids[0]!, 9999]), /não encontrada/);
  assert.equal((await state(ana)).cards.length, 3);
  assert.deepEqual(await game.sellCards(ana, 1, [ids[0]!, ids[2]!, ids[2]!]), { sold: 2, amount: 700 });
  const s = await state(ana);
  assert.deepEqual([s.balance, s.cards.map((c) => c.id)], [800, [ids[1]]]);
  assert.equal((await playerTotals()).find((t) => t.name === "Ana")!.spent, 200);
  const twice = await Promise.allSettled([1, 2].map(() => game.sellCards(ana, 1, [ids[1]!])));
  assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
  await buy(ana);
  await draw();
  await rejects(game.sellCards(ana, 1, [(await state(ana)).cards[0]!.id]), /já começou/);
});

test("saldo pode ser definido, e ajustado para todos de uma vez ou para ninguém", options, async () => {
  const ana = await player("Ana", 1000);
  const beto = await player("Beto", 300);
  const balances = async () => [(await state(ana)).balance, (await state(beto)).balance];
  await game.adjustBalance(ana, "definir", 50);
  await game.adjustBalance(null, "adicionar", 100);
  assert.deepEqual(await balances(), [150, 400]);
  await rejects(game.adjustBalance(null, "remover", 200), /Ana só tem/);
  assert.deepEqual(await balances(), [150, 400]);
  await game.adjustBalance(null, "definir", 0);
  assert.deepEqual(await balances(), [0, 0]);
  parseBackup(JSON.stringify(await exportBackup())); // confere que os saldos batem com o extrato
});

test("organizador joga com cartela que marca sozinha", options, async () => {
  const ana = await player("Ana", 1000);
  assert.equal(await game.joinAsHost("ANA"), "Ana"); // aproveita o cadastro existente
  await rejects(game.joinAsHost("Outro"), /já está jogando/);
  assert.equal(await game.findHost(), ana);
  await rejects(game.setAutoMark(ana, false), /sempre marcam/);
  await buy(ana);
  for (let i = 0; i < 75; i++) await draw();
  assert.equal((await state(ana)).cards[0]!.marks.length, 24);
  await game.leaveAsHost();
  await game.joinAsHost("Murilo");
  assert.equal((await game.getAdminState()).players.find((p) => p.isHost)!.name, "Murilo");
});

test("organizador entra no jogo já com saldo", options, async () => {
  const host = async () => (await game.getAdminState()).players.find((p) => p.isHost)!;
  await game.joinAsHost("Murilo", 1500);
  assert.equal((await host()).balance, 1500);
  await buy((await host()).id);
  await game.leaveAsHost();
  await game.joinAsHost("murilo", 500); // soma ao que já tinha
  assert.equal((await host()).balance, 1800);
  const types = (await movements(2 ** 31 - 1)).list.map((m) => [m.type, m.amount]);
  assert.deepEqual(types, [["ajuste", 500], ["compra", -200], ["saldo_inicial", 1500]]);
  parseBackup(JSON.stringify(await exportBackup())); // saldos batem com as movimentações
});

test("relatório soma gasto e ganho no total e por rodada", options, async () => {
  const ana = await player("Ana", 1000);
  const beto = await player("Beto", 1000);
  await buy(ana, 2);
  await buy(beto, 2);
  await game.sellCards(beto, 1, [(await state(beto)).cards[0]!.id]);
  for (let i = 0; i < 75; i++) await draw();
  await game.confirmWin({ roundId: 1, cardId: (await state(beto)).cards[0]!.id, kind: "cheia", amount: 500 });
  await game.endRound(1);
  await buy(ana);
  const report = async (round?: number) =>
    (await playerTotals(round)).map((t) => [t.name, t.rounds, t.cards, t.spent, t.won]);
  assert.deepEqual(await report(), [["Beto", 1, 1, 200, 500], ["Ana", 2, 3, 600, 0]]);
  assert.deepEqual(await report(1), [["Beto", 1, 1, 200, 500], ["Ana", 1, 2, 400, 0]]);
  assert.deepEqual(await report(2), [["Ana", 1, 1, 200, 0]]);
});
