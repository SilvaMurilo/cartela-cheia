import { useState } from "react";
import { canWin, evaluateCard } from "~/lib/bingo";
import { money } from "~/lib/format";
import type { AdminPlayer, AdminState, BalanceMode, Card, Kind } from "~/lib/types";
import type { Live } from "~/lib/use-live";
import { BingoCard } from "./bingo";
import { KIND_LABEL, winsOf } from "./play";
import { Button, MoneyField, Sheet } from "./ui";

/** Ajusta o saldo de um jogador ou, com `player` null, de todos de uma vez. */
export function BalanceSheet({
  player,
  live: { send, pending },
  onClose,
}: {
  player: AdminPlayer | null;
  live: Live<AdminState>;
  onClose: () => void;
}) {
  const submit = (mode: BalanceMode, variant: "go" | "danger" | "primary", label: string, className = "") => (
    <Button type="submit" variant={variant} value={mode} className={className} disabled={pending !== null}>
      {label}
    </Button>
  );
  return (
    <Sheet title={player ? `Saldo de ${player.name}` : "Saldo de todos"} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const mode = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "adicionar";
          const amount = String(new FormData(e.currentTarget).get("amount"));
          const reply = await send("saldo", { playerId: player?.id ?? "todos", mode, amount });
          if (reply.ok) onClose();
        }}
      >
        <p className="text-xl">
          {player ? (
            <>
              Saldo atual: <strong>{money(player.balance)}</strong>
            </>
          ) : (
            "O valor vale para cada jogador, inclusive você, se estiver jogando."
          )}
        </p>
        <MoneyField label="Valor (R$)" name="amount" required />
        <div className="grid grid-cols-2 gap-3">
          {submit("adicionar", "go", "Adicionar")}
          {submit("remover", "danger", "Remover")}
          {submit("definir", "primary", "Deixar exatamente este valor", "col-span-2")}
        </div>
      </form>
    </Sheet>
  );
}

/** Confere cartelas pelos números sorteados e marca quem ganhou. */
export function CheckSheet({
  player,
  cardId,
  live,
  onClose,
}: {
  player: AdminPlayer;
  /** Só esta cartela; sem ela, mostra todas. */
  cardId?: number;
  live: Live<AdminState>;
  onClose: () => void;
}) {
  return (
    <Sheet title={`Cartelas de ${player.name}`} onClose={onClose}>
      <div className="space-y-6">
        {player.cards.map(
          (card, i) =>
            (cardId === undefined || card.id === cardId) && (
              <CheckCard key={card.id} card={card} title={`Cartela ${i + 1}`} live={live} onDone={onClose} />
            ),
        )}
      </div>
    </Sheet>
  );
}

function CheckCard({
  card,
  title,
  live: { state, send, pending },
  onDone,
}: {
  card: Card;
  title: string;
  live: Live<AdminState>;
  onDone: () => void;
}) {
  const { round, wins, claims } = state;
  const [amount, setAmount] = useState("");
  const result = evaluateCard(card.numbers, round.draws);
  const claimed = claims.filter((c) => c.cardId === card.id);
  const kinds = (["linha", "cheia"] as const).filter((kind) => canWin(result, kind, winsOf(wins, card.id, kind)));
  const forgotten = result.marked.filter(Boolean).length - 1 - card.marks.length;
  const over = (kind: Kind) =>
    wins.filter((w) => w.kind === kind).length >= (kind === "linha" ? round.lineGoal : round.fullGoal);

  async function run(intent: string, fields: Record<string, string | number>) {
    const reply = await send(intent, { roundId: round.id, ...fields });
    if (reply.ok) onDone();
  }

  return (
    <BingoCard card={card} title={title}>
      {round.draws.length > 0 && (
        <div className="space-y-3 pt-1 text-lg">
          <p className={`rounded-2xl p-3 font-bold ${kinds.length ? "bg-n text-white" : "bg-gold"}`}>
            {result.bingoAt !== null
              ? `Confere: cheia na ${result.bingoAt}ª bola.`
              : result.lineAt !== null
                ? `Confere: ${result.lines.length === 1 ? "1 linha" : `${result.lines.length} linhas`}, a primeira na ${result.lineAt}ª bola.`
                : "Pelos números sorteados, ainda não tem linha."}
          </p>
          {forgotten > 0 && (
            <p>{forgotten === 1 ? "1 número que já saiu não foi marcado." : `${forgotten} números que já saíram não foram marcados.`}</p>
          )}
          {kinds.length > 0 && (
            <>
              <MoneyField
                label="Prêmio (R$)"
                hint="Pode deixar vazio e só marcar quem ganhou."
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              {kinds.filter(over).map((kind) => (
                <p key={kind} className="font-bold">
                  {kind === "linha" ? "As linhas" : "As cheias"} combinadas já saíram. Marque só se for empate.
                </p>
              ))}
              {kinds.map((kind) => (
                <Button
                  key={kind}
                  variant="go"
                  className="w-full"
                  disabled={pending !== null}
                  onClick={() => run("confirmar-ganhador", { cardId: card.id, kind, amount })}
                >
                  Ganhou {kind}
                </Button>
              ))}
            </>
          )}
          {claimed.map((claim) => (
            <Button
              key={claim.id}
              variant="plain"
              className="w-full text-i"
              disabled={pending !== null}
              onClick={() => run("recusar-aviso", { claimId: claim.id })}
            >
              Recusar aviso de {KIND_LABEL[claim.kind].toLowerCase()}
            </Button>
          ))}
        </div>
      )}
    </BingoCard>
  );
}
