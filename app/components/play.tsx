import { useEffect, useRef, useState } from "react";
import { canWin, evaluateCard } from "~/lib/bingo";
import { money } from "~/lib/format";
import type { Card, Claim, Kind, RoundInfo, Win } from "~/lib/types";
import type { Live } from "~/lib/use-live";
import { BingoCard } from "./bingo";
import { Button, Sheet } from "./ui";

type Sender = Pick<Live<unknown>, "send" | "pending">;

type Player = {
  balance: number;
  autoMark: boolean;
  cards: Card[];
  round: RoundInfo;
  cardPrice: number;
  wins: Win[];
  claims: Claim[];
};

export const KIND_LABEL: Record<Kind, string> = { linha: "Linha", cheia: "Cheia" };

export const winsOf = (wins: Win[], cardId: number, kind: Kind) =>
  wins.filter((w) => w.cardId === cardId && w.kind === kind).length;

/** Quanto falta sair nesta rodada, e quem já ganhou. */
export function RoundPrizes({ round, wins }: { round: RoundInfo; wins: Win[] }) {
  const rows = (
    [
      ["linha", "Linhas", round.lineGoal],
      ["cheia", "Cheias", round.fullGoal],
    ] as const
  ).filter(([kind, , goal]) => goal > 0 || wins.some((w) => w.kind === kind));
  return (
    <dl aria-label="Prêmios da rodada" className="grid auto-cols-fr grid-flow-col gap-3 text-center">
      {rows.map(([kind, label, goal]) => {
        const winners = wins.filter((w) => w.kind === kind);
        return (
          <div key={kind} className="min-w-0 rounded-2xl border-2 border-line bg-white p-3">
            <dt className="font-bold">{label}</dt>
            <dd>
              <strong className="tabular font-display text-2xl">
                {winners.length} de {goal}
              </strong>
              {winners.length > 0 && (
                <span className="block wrap-anywhere">{winners.map((w) => w.name).join(", ")}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

type Mark = { cardId: number; number: number };

/**
 * Toques rápidos nunca se perdem: aparecem na hora e vão para o servidor em
 * lotes, um de cada vez. O servidor recusa número que ainda não saiu.
 */
function useMarks(roundId: number, { send, pending }: Sender) {
  const [queue, setQueue] = useState<Mark[]>([]);
  const sending = useRef(false);
  useEffect(() => {
    if (!queue.length || pending !== null || sending.current) return;
    sending.current = true;
    const marks = queue.map((m) => `${m.cardId}:${m.number}`).join();
    send("marcar", { roundId, marks }).then(() => {
      sending.current = false;
      setQueue((now) => now.filter((m) => !queue.includes(m)));
    });
  }, [queue, pending, roundId, send]);
  return {
    queue,
    mark: (cardId: number, number: number) =>
      setQueue((now) =>
        now.some((m) => m.cardId === cardId && m.number === number) ? now : [...now, { cardId, number }],
      ),
  };
}

/** Compra, venda, marcação e avisos: a mesma tela para os jogadores e para o organizador. */
export function PlayArea({ player, live, broke }: { player: Player; live: Sender; broke: string }) {
  const { round, cards, wins, claims, autoMark } = player;
  const { send, pending } = live;
  const { queue, mark } = useMarks(round.id, live);
  const [selling, setSelling] = useState<Card[] | null>(null);
  const started = round.draws.length > 0;

  function claimButton(card: Card, marks: number[], kind: Kind) {
    if (claims.some((c) => c.cardId === card.id && c.kind === kind)) {
      return (
        <p key={kind} role="status" className="rounded-2xl bg-gold p-3 text-center text-lg font-bold">
          {KIND_LABEL[kind]} avisada. Esperando a conferência…
        </p>
      );
    }
    const goal = kind === "linha" ? round.lineGoal : round.fullGoal;
    if (wins.filter((w) => w.kind === kind).length >= goal) return null;
    if (!canWin(evaluateCard(card.numbers, marks), kind, winsOf(wins, card.id, kind))) return null;
    return (
      <Button
        key={kind}
        variant={kind === "linha" ? "primary" : "danger"}
        className="w-full text-2xl!"
        disabled={pending !== null || queue.length > 0}
        onClick={() => send("avisar", { roundId: round.id, cardId: card.id, kind })}
      >
        Avisar: fiz {kind}!
      </Button>
    );
  }

  return (
    <>
      {!started && <Shop player={player} live={live} broke={broke} />}
      {started && cards.length === 0 && (
        <p className="rounded-2xl bg-white p-5 text-center text-xl">
          O sorteio já começou. Você poderá comprar cartelas na próxima rodada.
        </p>
      )}
      {cards.length > 0 && (
        <section>
          <h2 className="text-3xl">{cards.length === 1 ? "Sua cartela" : `Suas ${cards.length} cartelas`}</h2>
          <p className="mb-3 text-lg">
            {autoMark ? "Os números são marcados sozinhos." : "Toque nos números que saírem."} Completou uma linha, em
            pé ou deitada, ou a cartela cheia? Avise!
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            {cards.map((card, i) => {
              const marks = [...card.marks, ...queue.filter((m) => m.cardId === card.id).map((m) => m.number)];
              return (
                <BingoCard
                  key={card.id}
                  card={{ ...card, marks }}
                  title={`Cartela ${i + 1}`}
                  last={autoMark ? round.draws.at(-1) : undefined}
                  onMark={started && !autoMark ? (n) => mark(card.id, n) : undefined}
                >
                  {started ? (
                    <>
                      {claimButton(card, marks, "cheia")}
                      {claimButton(card, marks, "linha")}
                    </>
                  ) : (
                    <Button
                      variant="plain"
                      className="w-full text-lg!"
                      disabled={pending !== null}
                      onClick={() => setSelling([card])}
                    >
                      Vender por {money(card.price)}
                    </Button>
                  )}
                </BingoCard>
              );
            })}
          </div>
          {!started && cards.length > 1 && (
            <Button variant="plain" className="mt-5 w-full" disabled={pending !== null} onClick={() => setSelling(cards)}>
              Vender todas
            </Button>
          )}
        </section>
      )}

      {selling && !started && (
        <Sheet
          title={selling.length === 1 ? "Vender esta cartela?" : `Vender ${selling.length} cartelas?`}
          onClose={() => setSelling(null)}
        >
          <p className="mb-5 text-lg">
            Voltam <strong>{money(selling.reduce((sum, c) => sum + c.price, 0))}</strong> para o saldo. Se comprar de
            novo, os números serão outros.
          </p>
          <Button
            variant="danger"
            className="w-full"
            disabled={pending !== null}
            onClick={async () => {
              await send("vender", { roundId: round.id, cards: selling.map((c) => c.id).join() });
              setSelling(null);
            }}
          >
            Sim, vender
          </Button>
        </Sheet>
      )}
    </>
  );
}

const MAX = 20;

function Shop({ player, live, broke }: { player: Player; live: Sender; broke: string }) {
  const { balance, cardPrice, round } = player;
  const { send, pending } = live;
  const [wanted, setWanted] = useState(1);
  const affordable = Math.min(MAX, Math.floor(balance / cardPrice));
  const quantity = Math.max(1, Math.min(wanted, affordable));

  async function buy() {
    const reply = await send("comprar", { quantity, price: cardPrice, roundId: round.id });
    if (reply.ok) setWanted(1);
  }

  return (
    <section className="rounded-3xl border-4 border-ink bg-white p-4">
      <h2 className="text-2xl">Comprar cartelas</h2>
      <p className="text-lg">Cada uma custa {money(cardPrice)}.</p>
      {affordable < 1 ? (
        <p className="mt-3 rounded-2xl bg-gold p-3 text-lg font-bold">
          Seu saldo não dá para uma cartela. {broke}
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
            {pending === "comprar" ? "Comprando…" : `Comprar por ${money(quantity * cardPrice)}`}
          </Button>
        </>
      )}
    </section>
  );
}
