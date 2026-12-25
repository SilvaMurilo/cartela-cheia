import { useEffect, useRef, useState } from "react";
import { CARD_LINES, evaluateCard, FREE_INDEX, letterOf, LETTERS, type Evaluation } from "~/lib/bingo";
import type { Card } from "~/lib/types";
import { Button } from "./ui";

const BG = { B: "bg-b", I: "bg-i", N: "bg-n", G: "bg-g", O: "bg-o" };
const TEXT = { B: "text-b", I: "text-i", N: "text-n", G: "text-g", O: "text-o" };

export function BingoBall({ number, big = false }: { number: number; big?: boolean }) {
  const letter = letterOf(number);
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-full ${BG[letter]} ${big ? "size-40 shadow-[inset_-10px_-12px_0_rgb(0_0_0/0.18)]" : "size-13"}`}
    >
      <span
        className={`grid place-items-center rounded-full bg-white font-display leading-none font-extrabold text-ink ${big ? "size-27" : "size-9 text-xl"}`}
      >
        {big && <span className={`-mb-3 text-2xl ${TEXT[letter]}`}>{letter}</span>}
        <span className={`tabular ${big ? "text-6xl" : ""}`}>{number}</span>
      </span>
    </span>
  );
}

/** Último número em destaque e os quatro anteriores. */
export function LastNumbers({ draws, empty }: { draws: number[]; empty: string }) {
  const last = draws.at(-1);
  const previous = draws.slice(-5, -1).reverse();
  return (
    <section aria-label="Último número sorteado" className="flex flex-col items-center gap-3 py-2">
      <div aria-live="assertive" className={`grid place-items-center ${last ? "min-h-40" : "py-3"}`}>
        {last ? (
          <span key={draws.length} className="animate-ball">
            <span className="sr-only">
              Saiu {letterOf(last)} {last}
            </span>
            <span aria-hidden>
              <BingoBall number={last} big />
            </span>
          </span>
        ) : (
          <p className="max-w-72 text-center font-display text-2xl leading-tight font-bold">{empty}</p>
        )}
      </div>
      {last && (
        <div className="flex min-h-13 items-center gap-2 max-[350px]:[&>:last-child]:hidden">
          <span className="font-bold whitespace-nowrap">{draws.length}ª bola</span>
          {previous.map((n) => (
            <BingoBall key={n} number={n} />
          ))}
        </div>
      )}
    </section>
  );
}

/** Painel de 1 a 75: em colunas no celular, em linhas em telas largas. */
export function NumberBoard({ draws }: { draws: number[] }) {
  const out = new Set(draws);
  return (
    <div className="grid grid-cols-5 gap-1.5 md:grid-cols-1">
      {LETTERS.map((letter, col) => (
        <div key={letter} className="flex flex-col gap-1 md:flex-row">
          <span
            aria-hidden
            className={`grid h-9 place-items-center rounded-lg font-display text-xl font-extrabold text-white md:w-11 ${BG[letter]}`}
          >
            {letter}
          </span>
          {Array.from({ length: 15 }, (_, i) => col * 15 + i + 1).map((n) => (
            <span
              key={n}
              className={`tabular grid h-9 place-items-center rounded-lg text-xl font-bold md:flex-1 ${
                out.has(n) ? `text-white ${BG[letter]}` : "bg-white text-soft"
              } ${n === draws.at(-1) ? "ring-4 ring-ink" : ""}`}
            >
              {n}
              {out.has(n) && <span className="sr-only"> sorteado</span>}
            </span>
          ))}
        </div>
      ))}
    </div>
  );
}

export function BingoCard({
  card,
  title,
  last,
  onMark,
  children,
}: {
  card: Card;
  title: string;
  /** Número a destacar. Quem marca à mão não recebe essa dica. */
  last?: number;
  /** Se existir, cada número vira um botão. */
  onMark?: (number: number) => void;
  children?: React.ReactNode;
}) {
  const result = evaluateCard(card.numbers, card.marks);
  const bingo = result.bingoAt !== null;
  const inLine = new Set(result.lines.flatMap((line) => CARD_LINES[line]!));
  return (
    <article
      aria-label={title}
      className={`rounded-3xl border-4 p-2.5 ${bingo ? "border-i bg-sun" : result.lines.length ? "border-g bg-white" : "border-ink bg-white"}`}
    >
      <header className="mb-2 flex min-h-9 items-center justify-between px-1.5">
        <h3 className="text-xl">{title}</h3>
        <CardStatus result={result} />
      </header>
      <div className="grid grid-cols-5 gap-1">
        {LETTERS.map((letter) => (
          <span
            key={letter}
            aria-hidden
            className={`grid h-10 place-items-center rounded-lg font-display text-2xl font-extrabold text-white ${BG[letter]}`}
          >
            {letter}
          </span>
        ))}
        {card.numbers.map((n, i) => {
          const marked = result.marked[i];
          const cell = `grid aspect-square w-full place-items-center rounded-lg ${inLine.has(i) ? "bg-gold" : "bg-paper"}`;
          if (i === FREE_INDEX) {
            return (
              <span key={i} className={cell}>
                <span className="font-display text-base font-extrabold">LIVRE</span>
              </span>
            );
          }
          const ball = (
            <span
              className={`tabular grid size-[88%] place-items-center rounded-full font-display text-3xl leading-none font-bold ${
                marked ? `animate-stamp text-white ${BG[LETTERS[i % 5]!]}` : ""
              } ${n === last ? "ring-4 ring-ink" : ""}`}
            >
              {n}
              {marked && <span className="sr-only"> marcado</span>}
            </span>
          );
          return onMark && !marked ? (
            <button key={i} type="button" className={cell} aria-label={`Marcar ${n}`} onClick={() => onMark(n)}>
              {ball}
            </button>
          ) : (
            <span key={i} className={cell}>
              {ball}
            </span>
          );
        })}
      </div>
      {children && <div className="mt-2.5 space-y-2 empty:hidden">{children}</div>}
    </article>
  );
}

function CardStatus({ result }: { result: Evaluation }) {
  if (result.bingoAt !== null) {
    return (
      <strong className="animate-party rounded-xl bg-i px-3 py-1 font-display text-xl text-white">BINGO!</strong>
    );
  }
  return (
    <span className="flex items-center gap-2">
      {result.lines.length > 0 && (
        <strong className="rounded-xl bg-g px-3 py-1 font-display text-lg text-white">
          {result.lines.length === 1 ? "LINHA!" : `${result.lines.length} LINHAS!`}
        </strong>
      )}
      <span className="text-base font-bold text-soft">
        {result.missing === 1 ? "Falta 1" : `Faltam ${result.missing}`}
      </span>
    </span>
  );
}

/** Verdadeiro quando o organizador confirma uma cheia nova desde que a tela foi aberta. */
export function useNewBingo(ids: string[]) {
  const seen = useRef(new Set(ids));
  const [celebrating, setCelebrating] = useState(false);
  const key = ids.join();
  useEffect(() => {
    const fresh = key.split(",").filter((id) => id && !seen.current.has(id));
    if (fresh.length === 0) return;
    for (const id of fresh) seen.current.add(id);
    setCelebrating(true);
  }, [key]);
  return [celebrating, () => setCelebrating(false)] as const;
}

const COLORS = ["#1d5fd1", "#cf2430", "#0b7a43", "#ffffff", "#a01a6c"];

export function Celebration({ title, onClose }: { title: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={`Bingo! ${title}`}
      onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-sun text-ink"
    >
      <div aria-hidden className="confetti pointer-events-none absolute inset-0">
        {Array.from({ length: 48 }, (_, i) => (
          <span
            key={i}
            className="absolute top-0 h-5 w-3"
            style={{
              left: `${(i * 37) % 100}%`,
              background: COLORS[i % COLORS.length],
              animation: `confetti ${2.6 + (i % 7) * 0.4}s linear ${-(i % 11) * 0.45}s infinite`,
            }}
          />
        ))}
      </div>
      <div className="relative grid h-full content-center justify-items-center gap-8 p-6 text-center">
        <p className="animate-party font-display text-[min(20vw,8rem)] leading-none font-extrabold text-i">BINGO!</p>
        <p className="font-display text-3xl font-bold wrap-anywhere">{title}</p>
        <Button className="w-full max-w-xs" onClick={() => ref.current?.close()}>
          Continuar
        </Button>
      </div>
    </dialog>
  );
}
