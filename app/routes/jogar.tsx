import { Form, redirect } from "react-router";
import { Celebration, LastNumbers, NumberBoard, useNewBingo } from "~/components/bingo";
import { PlayArea, RoundPrizes } from "~/components/play";
import { Bunting, Offline, Toast } from "~/components/ui";
import { money, plural } from "~/lib/format";
import type { PlayerState } from "~/lib/types";
import { useLive } from "~/lib/use-live";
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
  const { draws, paused } = state.round;
  const [celebrating, stopCelebrating] = useNewBingo(
    state.wins.filter((w) => w.kind === "cheia" && state.cards.some((c) => c.id === w.cardId)).map((w) => String(w.id)),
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

        {paused && (
          <p role="status" className="rounded-2xl bg-ink px-4 py-3 text-center text-xl font-bold text-white">
            Jogo pausado para conferência
          </p>
        )}

        {state.prizes > 0 && (
          <p className="rounded-2xl bg-n px-4 py-3 text-center text-xl font-bold text-white">
            Você ganhou {money(state.prizes)} nesta rodada!
          </p>
        )}

        <RoundPrizes round={state.round} wins={state.wins} />

        <PlayArea player={state} live={live} broke="Peça saldo a quem organiza o bingo." />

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
