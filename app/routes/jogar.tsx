import { useState } from "react";
import { Form, redirect } from "react-router";
import { BingoCard, Celebration, LastNumbers, NumberBoard, useNewBingo } from "~/components/bingo";
import { Bunting, Button, Offline, Toast } from "~/components/ui";
import { evaluateCard } from "~/lib/bingo";
import { money, plural } from "~/lib/format";
import type { PlayerState } from "~/lib/types";
import { useLive, type Live } from "~/lib/use-live";
import { getPlayerState } from "~/server/game.server";
import { getPlayerId } from "~/server/session.server";
import type { Route } from "./+types/jogar";

export async function loader({ request }: Route.LoaderArgs) {
  const id = await getPlayerId(request);
  const state = id && (await getPlayerState(id));
  if (!state) throw redirect("/entrar");
  return state;
}

export const shouldRevalidate = () => false;

export default function Jogar({ loaderData }: Route.ComponentProps) {
  const live = useLive<PlayerState>("/api/jogar", "/entrar", loaderData);
  const { state, online, notice } = live;
  const { draws } = state.round;
  const cards = state.cards.map((card, i) => ({
    card,
    title: `Cartela ${i + 1}`,
    result: evaluateCard(card.numbers, draws),
  }));
  const [celebrating, stopCelebrating] = useNewBingo(
    cards.filter((c) => c.result.bingoAt !== null).map((c) => String(c.card.id)),
  );

  return (
    <div className="min-h-dvh pb-[max(2rem,env(safe-area-inset-bottom))]">
      <Toast notice={notice} />
      {celebrating && <Celebration title={`Parabéns, ${state.name}!`} onClose={stopCelebrating} />}

      <header className="sticky top-0 z-10 bg-sun pt-[env(safe-area-inset-top)] shadow-md">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
          <div className="min-w-0">
            <h1 className="truncate text-2xl">{state.name}</h1>
            <p className="text-base font-bold">Rodada {state.round.number}</p>
          </div>
          <p className="shrink-0 text-right leading-tight">
            <span className="block text-base font-bold">Seu saldo</span>
            <strong className="tabular font-display text-3xl font-extrabold">{money(state.balance)}</strong>
          </p>
        </div>
        <Offline online={online} />
      </header>
      <Bunting />

      <main className="mx-auto max-w-4xl space-y-6 px-4 pt-4">
        <LastNumbers draws={draws} empty="O sorteio ainda não começou" />

        {state.prizes > 0 && (
          <p className="rounded-2xl bg-n px-4 py-3 text-center text-xl font-bold text-white">
            Você ganhou {money(state.prizes)} nesta rodada!
          </p>
        )}

        {draws.length === 0 ? (
          <Shop live={live} />
        ) : (
          cards.length === 0 && (
            <p className="rounded-2xl bg-white p-5 text-center text-xl">
              O sorteio já começou. Você poderá comprar cartelas na próxima rodada.
            </p>
          )
        )}

        {cards.length > 0 && (
          <section>
            <h2 className="mb-3 text-3xl">{cards.length === 1 ? "Sua cartela" : `Suas ${cards.length} cartelas`}</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              {cards.map(({ card, title }) => (
                <BingoCard key={card.id} card={card} title={title} draws={draws} />
              ))}
            </div>
          </section>
        )}

        {draws.length > 0 && (
          <details className="rounded-3xl border-2 border-line p-3">
            <summary className="flex min-h-12 items-center font-display text-xl font-bold underline">
              Ver todos os números sorteados
            </summary>
            <div className="pt-3">
              <NumberBoard draws={draws} />
            </div>
          </details>
        )}

        <footer className="space-y-3 border-t-2 border-line pt-5 text-center">
          <p className="text-lg">
            Você já jogou <strong>{plural(state.stats.rounds, "rodada", "rodadas")}</strong> e comprou{" "}
            <strong>{plural(state.stats.cards, "cartela", "cartelas")}</strong>.
          </p>
          <Form method="post" action="/sair">
            <button className="min-h-12 px-4 text-lg font-bold underline">Sair</button>
          </Form>
        </footer>
      </main>
    </div>
  );
}

const MAX = 20;

function Shop({ live: { state, send, pending } }: { live: Live<PlayerState> }) {
  const [wanted, setWanted] = useState(1);
  const affordable = Math.min(MAX, Math.floor(state.balance / state.cardPrice));
  const quantity = Math.max(1, Math.min(wanted, affordable));

  async function buy() {
    const reply = await send("comprar", { quantity, price: state.cardPrice, roundId: state.round.id });
    if (reply.ok) setWanted(1);
  }

  return (
    <section className="rounded-3xl border-4 border-ink bg-white p-4">
      <h2 className="text-2xl">Comprar cartelas</h2>
      <p className="text-lg">Cada uma custa {money(state.cardPrice)}.</p>
      {affordable < 1 ? (
        <p className="mt-3 rounded-2xl bg-gold p-3 text-lg font-bold">
          Seu saldo não dá para uma cartela. Peça saldo a quem organiza o bingo.
        </p>
      ) : (
        <>
          <div className="my-4 flex items-center justify-center gap-5">
            <Button
              variant="plain"
              className="size-16 px-0! text-5xl!"
              aria-label="Uma cartela a menos"
              disabled={quantity <= 1}
              onClick={() => setWanted(quantity - 1)}
            >
              −
            </Button>
            <output className="tabular min-w-16 text-center font-display text-6xl leading-none font-extrabold">
              {quantity}
            </output>
            <Button
              variant="plain"
              className="size-16 px-0! text-5xl!"
              aria-label="Uma cartela a mais"
              disabled={quantity >= affordable}
              onClick={() => setWanted(quantity + 1)}
            >
              +
            </Button>
          </div>
          <Button variant="go" className="min-h-18! w-full text-2xl!" disabled={pending !== null} onClick={buy}>
            {pending ? "Comprando…" : `Comprar por ${money(quantity * state.cardPrice)}`}
          </Button>
        </>
      )}
    </section>
  );
}
