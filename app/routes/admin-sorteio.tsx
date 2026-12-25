import { useEffect, useState } from "react";
import { BalanceSheet, CheckSheet } from "~/components/admin-sheets";
import { LastNumbers, NumberBoard } from "~/components/bingo";
import { KIND_LABEL, PlayArea, RoundPrizes } from "~/components/play";
import { Button, Field, MoneyField, Sheet } from "~/components/ui";
import { MAX_NUMBER } from "~/lib/bingo";
import { money, plural } from "~/lib/format";
import { loadBag, shakeBag } from "~/lib/sound";
import type { Claim } from "~/lib/types";
import { useAdmin } from "./admin";

const MAX_GOAL = 20;

export default function Sorteio() {
  const live = useAdmin();
  const { state, send, pending } = live;
  const { round, players, claims, wins } = state;
  const { draws, paused } = round;
  const [open, setOpen] = useState<"fim" | "sem-cartelas" | "metas" | null>(null);
  const [checking, setChecking] = useState<Claim | null>(null);

  const [soundFailed, setSoundFailed] = useState(false);
  useEffect(() => void loadBag().catch(() => {}), []);

  const checked = checking && players.find((p) => p.id === checking.playerId);
  const sold = players.reduce((sum, p) => sum + p.cards.length, 0);
  const playing = players.filter((p) => p.cards.length > 0).length;
  const finished = draws.length >= MAX_NUMBER;
  const started = draws.length > 0;

  const draw = () => send("sortear", { roundId: round.id, drawn: draws.length });

  async function check(claim: Claim) {
    if (!paused) await send("pausar", { roundId: round.id });
    setChecking(claim);
  }

  return (
    <div className="space-y-6 pb-24">
      {claims.length > 0 && (
        <section aria-label="Avisos para conferir" aria-live="assertive" className="sticky top-2 z-10 space-y-2">
          {claims.map((claim) => (
            <div
              key={claim.id}
              className={`flex animate-pop items-center justify-between gap-3 rounded-2xl border-2 border-white p-3 text-white shadow-lg ${claim.kind === "cheia" ? "bg-i" : "bg-g"}`}
            >
              <div className="min-w-0">
                <p className="font-display text-xl leading-tight font-bold wrap-anywhere">
                  {KIND_LABEL[claim.kind]}: {claim.name}
                </p>
                <p className="text-base">Avisou na {claim.ball}ª bola</p>
              </div>
              <Button
                variant="plain"
                className="shrink-0 px-4! text-lg!"
                disabled={pending !== null}
                onClick={() => check(claim)}
              >
                {paused ? "Conferir" : "Pausar e conferir"}
              </Button>
            </div>
          ))}
        </section>
      )}

      {paused && (
        <p role="status" className="rounded-2xl bg-ink px-4 py-3 text-center text-xl font-bold text-white">
          Jogo pausado
        </p>
      )}

      <LastNumbers draws={draws} empty="Tudo pronto para o primeiro número" />

      <p className="text-center text-lg">
        <strong>{plural(sold, "cartela", "cartelas")}</strong> de{" "}
        <strong>{plural(playing, "jogador", "jogadores")}</strong>
        {!started && ". Compra e venda fecham no primeiro número."}
      </p>

      {started ? (
        <section className="space-y-2">
          <RoundPrizes round={round} wins={wins} />
          <button
            type="button"
            className="mx-auto block min-h-12 px-4 text-lg font-bold underline"
            onClick={() => setOpen("metas")}
          >
            Mudar linhas e cheias
          </button>
        </section>
      ) : (
        <section className="rounded-3xl border-4 border-ink bg-white p-4">
          <h2 className="mb-3 text-2xl">O que vale nesta rodada</h2>
          <Goals />
        </section>
      )}

      <section>
        <h2 className="mb-3 text-xl">
          Números sorteados: {draws.length} de {MAX_NUMBER}
        </h2>
        <NumberBoard draws={draws} />
      </section>

      <HostArea />

      <Button variant="danger" className="w-full" onClick={() => setOpen("fim")}>
        Fim da rodada
      </Button>

      <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 border-t-2 border-line bg-paper px-4 py-2.5">
        <div className="mx-auto flex max-w-4xl gap-2">
          <Button
            variant="plain"
            className="min-h-19! shrink-0 flex-col px-2! text-base!"
            aria-label="Balançar o saco de pedras"
            onClick={() =>
              shakeBag().then(
                () => setSoundFailed(false),
                () => setSoundFailed(true),
              )
            }
          >
            <svg
              aria-hidden
              viewBox="0 0 24 24"
              className="size-7 fill-none stroke-current stroke-2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M8 3h8l-2 4h-4L8 3Zm2 4c-4 2-6 6-6 9 0 4 3 5 8 5s8-1 8-5c0-3-2-7-6-9M9 14h.01M13 12h.01M15 16h.01M11 17h.01" />
            </svg>
            {soundFailed ? "Sem som" : "Balançar"}
          </Button>
          {started && !paused && (
            <Button
              variant="plain"
              className="min-h-19! shrink-0 flex-col px-2! text-base!"
              disabled={pending !== null}
              onClick={() => send("pausar", { roundId: round.id })}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-7 fill-current">
                <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
              </svg>
              Pausar
            </Button>
          )}
          {paused ? (
            <Button
              className="min-h-19! min-w-0 flex-1 text-2xl!"
              disabled={pending !== null}
              onClick={() => send("continuar", { roundId: round.id })}
            >
              Continuar o jogo
            </Button>
          ) : (
            <Button
              variant="go"
              className="min-h-19! min-w-0 flex-1 text-3xl!"
              disabled={pending !== null || finished}
              onClick={() => (!started && sold === 0 ? setOpen("sem-cartelas") : draw())}
            >
              {pending === "sortear" ? "Sorteando…" : finished ? "Acabou" : "Sortear"}
            </Button>
          )}
        </div>
      </div>

      {checked && checking && (
        <CheckSheet player={checked} cardId={checking.cardId} live={live} onClose={() => setChecking(null)} />
      )}

      {open === "metas" && (
        <Sheet title="Linhas e cheias da rodada" onClose={() => setOpen(null)}>
          <Goals />
        </Sheet>
      )}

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
          {claims.length > 0 && (
            <p className="mb-4 rounded-2xl bg-gold p-3 text-lg font-bold">
              Falta conferir: {claims.map((c) => `${c.kind} de ${c.name}`).join(", ")}. Depois de terminar, não dá
              mais para marcar ganhador nesta rodada.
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
    </div>
  );
}

/** Quantas linhas e quantas cheias valem na rodada. */
function Goals() {
  const { state, send, pending } = useAdmin();
  const { id, lineGoal, fullGoal } = state.round;
  const save = (lines: number, fulls: number) => send("metas", { roundId: id, lines, fulls });
  const rows = [
    { label: "Linhas", one: "linha", value: lineGoal, other: fullGoal, set: (n: number) => save(n, fullGoal) },
    { label: "Cheias", one: "cheia", value: fullGoal, other: lineGoal, set: (n: number) => save(lineGoal, n) },
  ];
  return (
    <div className="space-y-3">
      {rows.map(({ label, one, value, other, set }) => (
        <div key={label} className="flex items-center justify-between gap-3">
          <span className="font-display text-2xl font-bold">{label}</span>
          <span className="flex items-center gap-2">
            <Button
              variant="plain"
              className="size-14 px-0! text-4xl!"
              aria-label={`Uma ${one} a menos`}
              disabled={pending !== null || value <= (other === 0 ? 1 : 0)}
              onClick={() => set(value - 1)}
            >
              −
            </Button>
            <output className="tabular min-w-12 text-center font-display text-4xl font-extrabold">{value}</output>
            <Button
              variant="plain"
              className="size-14 px-0! text-4xl!"
              aria-label={`Uma ${one} a mais`}
              disabled={pending !== null || value >= MAX_GOAL}
              onClick={() => set(value + 1)}
            >
              +
            </Button>
          </span>
        </div>
      ))}
    </div>
  );
}

/** O organizador também joga, e as cartelas dele marcam sozinhas. */
function HostArea() {
  const live = useAdmin();
  const { state, send, pending } = live;
  const [adjusting, setAdjusting] = useState(false);
  const host = state.players.find((p) => p.isHost);

  if (!host) {
    return (
      <section id="jogar" className="scroll-mt-4 rounded-3xl border-2 border-line bg-white p-4">
        <h2 className="text-2xl">Jogar também</h2>
        <form
          className="mt-3 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            send("organizador-joga", { name: String(form.get("name")), amount: String(form.get("amount")) });
          }}
        >
          <Field
            label="Seu nome no jogo"
            name="name"
            maxLength={40}
            autoComplete="off"
            autoCapitalize="words"
            hint="Se você já está cadastrado como jogador, use o mesmo nome."
            required
          />
          <MoneyField
            label="Colocar saldo (R$)"
            name="amount"
            hint="Soma ao que você já tem. Pode deixar vazio."
          />
          <Button type="submit" className="w-full" disabled={pending !== null}>
            Entrar no jogo
          </Button>
        </form>
      </section>
    );
  }

  return (
    <section aria-label="Suas cartelas" className="space-y-5 border-t-2 border-line pt-5">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-lg wrap-anywhere">
          Você joga como <strong>{host.name}</strong>. Saldo: <strong>{money(host.balance)}</strong>
        </p>
        <Button variant="plain" className="shrink-0 px-4! text-lg!" onClick={() => setAdjusting(true)}>
          Saldo
        </Button>
      </div>
      <PlayArea
        player={{
          ...host,
          round: state.round,
          cardPrice: state.cardPrice,
          wins: state.wins,
          claims: state.claims.filter((c) => c.playerId === host.id),
        }}
        live={live}
        broke="Toque em Saldo para colocar mais."
      />
      {host.cards.length === 0 && (
        <button
          type="button"
          className="mx-auto block min-h-12 px-4 text-lg font-bold underline"
          disabled={pending !== null}
          onClick={() => send("organizador-sai")}
        >
          Parar de jogar
        </button>
      )}
      {adjusting && <BalanceSheet player={host} live={live} onClose={() => setAdjusting(false)} />}
    </section>
  );
}
