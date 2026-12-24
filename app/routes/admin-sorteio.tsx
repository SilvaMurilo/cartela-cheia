import { useState } from "react";
import { LastNumbers, NumberBoard } from "~/components/bingo";
import { Button, MoneyField, Sheet } from "~/components/ui";
import { MAX_NUMBER } from "~/lib/bingo";
import { money, plural } from "~/lib/format";
import { findWinners, type Winner } from "~/lib/winners";
import { useAdmin } from "./admin";

export default function Sorteio() {
  const { state, send, pending } = useAdmin();
  const { round, players } = state;
  const { draws } = round;
  const [open, setOpen] = useState<"fim" | "sem-cartelas" | null>(null);
  const [prizeFor, setPrizeFor] = useState<string | null>(null);

  const winners = findWinners(state);
  const prizeWinner = winners.find((w) => w.player.id === prizeFor);
  const unpaid = winners.filter((w) => w.bingoAt !== null && w.player.prizes === 0);
  const sold = players.reduce((sum, p) => sum + p.cards.length, 0);
  const playing = players.filter((p) => p.cards.length > 0).length;
  const finished = draws.length >= MAX_NUMBER;

  const draw = () => send("sortear", { roundId: round.id, drawn: draws.length });

  return (
    <div className="space-y-6 pb-24">
      <LastNumbers draws={draws} empty="Tudo pronto para o primeiro número" />

      <p className="text-center text-lg">
        <strong>{plural(sold, "cartela", "cartelas")}</strong> de{" "}
        <strong>{plural(playing, "jogador", "jogadores")}</strong>
        {draws.length === 0 && ". A venda fecha no primeiro número."}
      </p>

      {winners.length > 0 && (
        <section aria-label="Quem fez linha ou bingo" aria-live="polite" className="space-y-3">
          {winners.map((w) => (
            <WinnerRow key={w.player.id} winner={w} onPrize={() => setPrizeFor(w.player.id)} />
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl">
          Números sorteados: {draws.length} de {MAX_NUMBER}
        </h2>
        <NumberBoard draws={draws} />
      </section>

      <Button variant="danger" className="w-full" onClick={() => setOpen("fim")}>
        Fim da rodada
      </Button>

      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 border-t-2 border-line bg-paper px-4 py-2.5">
        <Button
          variant="go"
          className="mx-auto flex min-h-19! w-full max-w-4xl text-3xl!"
          disabled={pending !== null || finished}
          onClick={() => (draws.length === 0 && sold === 0 ? setOpen("sem-cartelas") : draw())}
        >
          {pending === "sortear" ? "Sorteando…" : finished ? "Todos os números saíram" : "Sortear número"}
        </Button>
      </div>

      {open === "sem-cartelas" && (
        <Sheet title="Sortear sem cartelas?" onClose={() => setOpen(null)}>
          <p className="mb-5 text-lg">
            Ninguém comprou cartela ainda. Depois do primeiro número, a venda fecha até a próxima rodada.
          </p>
          <Button
            variant="go"
            className="w-full"
            onClick={() => {
              setOpen(null);
              draw();
            }}
          >
            Sortear mesmo assim
          </Button>
        </Sheet>
      )}

      {open === "fim" && (
        <Sheet title={`Terminar a rodada ${round.number}?`} onClose={() => setOpen(null)}>
          <p className="mb-4 text-lg">
            As cartelas e os números saem da tela de todos. Jogadores, saldos e histórico continuam guardados.
          </p>
          {unpaid.length > 0 && (
            <p className="mb-4 rounded-2xl bg-gold p-3 text-lg font-bold">
              Bingo sem prêmio pago: {unpaid.map((w) => w.player.name).join(", ")}. Depois de terminar, não dá mais
              para pagar o prêmio desta rodada.
            </p>
          )}
          <Button
            variant="danger"
            className="w-full"
            disabled={pending !== null}
            onClick={async () => {
              await send("fim-da-rodada", { roundId: round.id });
              setOpen(null);
            }}
          >
            Sim, terminar a rodada
          </Button>
        </Sheet>
      )}

      {prizeWinner && (
        <Sheet title={`Prêmio para ${prizeWinner.player.name}`} onClose={() => setPrizeFor(null)}>
          <form
            className="space-y-5"
            onSubmit={async (e) => {
              e.preventDefault();
              const amount = String(new FormData(e.currentTarget).get("amount"));
              const reply = await send("premiar", { playerId: prizeWinner.player.id, roundId: round.id, amount });
              if (reply.ok) setPrizeFor(null);
            }}
          >
            {prizeWinner.player.prizes > 0 && (
              <p className="rounded-2xl bg-gold p-3 text-lg font-bold">
                Já recebeu {money(prizeWinner.player.prizes)} nesta rodada.
              </p>
            )}
            <MoneyField label="Valor do prêmio (R$)" name="amount" required />
            <Button type="submit" variant="go" className="w-full" disabled={pending !== null}>
              Creditar prêmio
            </Button>
          </form>
        </Sheet>
      )}
    </div>
  );
}

function WinnerRow({ winner: { player, lineAt, bingoAt }, onPrize }: { winner: Winner; onPrize: () => void }) {
  const bingo = bingoAt !== null;
  return (
    <div
      className={`flex animate-pop items-center justify-between gap-3 rounded-2xl p-3 text-white ${bingo ? "bg-i" : "bg-g"}`}
    >
      <div className="min-w-0">
        <p className="font-display text-xl leading-tight font-bold wrap-anywhere">
          {bingo ? "BINGO!" : "Linha:"} {player.name}
        </p>
        <p className="text-base">
          Na {bingo ? bingoAt : lineAt}ª bola
          {player.prizes > 0 && `. Recebeu ${money(player.prizes)}`}
        </p>
      </div>
      <Button variant="plain" className="shrink-0 px-4! text-lg!" onClick={onPrize}>
        Dar prêmio
      </Button>
    </div>
  );
}
