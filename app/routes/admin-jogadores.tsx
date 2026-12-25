import { useState } from "react";
import { BalanceSheet, CheckSheet } from "~/components/admin-sheets";
import { Button, Field, MoneyField, Sheet } from "~/components/ui";
import { money, plural } from "~/lib/format";
import type { AdminPlayer } from "~/lib/types";
import { useAdmin } from "./admin";

type Panel = { kind: "novo" | "saldo-todos" } | { kind: "saldo" | "cartelas" | "editar"; id: string };

export default function Jogadores() {
  const live = useAdmin();
  const { state, send, pending } = live;
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);
  const player = panel && "id" in panel ? state.players.find((p) => p.id === panel.id) : undefined;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-3xl">Jogadores</h2>
        <Button variant="go" className="px-4! text-lg! whitespace-nowrap" onClick={() => setPanel({ kind: "novo" })}>
          Novo jogador
        </Button>
      </div>

      {state.players.length > 0 && (
        <Button variant="plain" className="w-full" onClick={() => setPanel({ kind: "saldo-todos" })}>
          Ajustar saldo de todos
        </Button>
      )}

      {state.players.length === 0 && (
        <p className="rounded-2xl bg-white p-5 text-lg">
          Cadastre o primeiro jogador. Ele entra com o nome e a senha 123.
        </p>
      )}

      <ul className="grid gap-3 sm:grid-cols-2">
        {state.players.map((p) => {
          const wins = state.wins.filter((w) => p.cards.some((c) => c.id === w.cardId));
          return (
            <li key={p.id} className="rounded-3xl border-2 border-line bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-2xl wrap-anywhere">{p.name}</h3>
                  <p className="text-base text-soft">
                    {p.cards.length ? plural(p.cards.length, "cartela", "cartelas") : "Sem cartelas"}
                    {wins.length > 0 && (
                      <strong className="text-n"> · Ganhou {wins.map((w) => w.kind).join(", ")}</strong>
                    )}
                  </p>
                </div>
                <strong className="tabular shrink-0 font-display text-2xl">{money(p.balance)}</strong>
              </div>
              {p.isHost ? (
                <p className="mt-2 flex min-h-12 items-center text-lg">Organizador: marca sozinho</p>
              ) : (
                <label className="mt-2 flex min-h-12 cursor-pointer items-center gap-3 text-lg">
                  <input
                    type="checkbox"
                    className="size-7 accent-n"
                    checked={p.autoMark}
                    disabled={pending !== null}
                    onChange={(e) => send("marcar-sozinho", { playerId: p.id, auto: e.target.checked ? 1 : 0 })}
                  />
                  Marca sozinho
                </label>
              )}
              <div className="mt-2 grid grid-cols-3 gap-2">
                <Button variant="plain" className="px-1! text-lg!" onClick={() => setPanel({ kind: "saldo", id: p.id })}>
                  Saldo
                </Button>
                <Button
                  variant="plain"
                  className="px-1! text-lg!"
                  disabled={p.cards.length === 0}
                  onClick={() => setPanel({ kind: "cartelas", id: p.id })}
                >
                  Cartelas
                </Button>
                <Button variant="plain" className="px-1! text-lg!" onClick={() => setPanel({ kind: "editar", id: p.id })}>
                  Editar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {panel?.kind === "novo" && <NewPlayer onClose={close} />}
      {player && panel?.kind === "saldo" && <BalanceSheet player={player} live={live} onClose={close} />}
      {panel?.kind === "saldo-todos" && <BalanceSheet player={null} live={live} onClose={close} />}
      {player && panel?.kind === "editar" && <EditPlayer player={player} onClose={close} />}
      {player && panel?.kind === "cartelas" && (
        <CheckSheet player={player} live={live} onClose={close} />
      )}
    </div>
  );
}

function NewPlayer({ onClose }: { onClose: () => void }) {
  const { send, pending } = useAdmin();
  return (
    <Sheet title="Novo jogador" onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          const reply = await send("criar-jogador", {
            name: String(form.get("name")),
            amount: String(form.get("amount")),
          });
          if (reply.ok) onClose();
        }}
      >
        <Field label="Nome" name="name" maxLength={40} autoComplete="off" autoCapitalize="words" required />
        <MoneyField label="Saldo inicial (R$)" name="amount" hint="A senha de todos os jogadores é 123." required />
        <Button type="submit" variant="go" className="w-full" disabled={pending !== null}>
          Cadastrar
        </Button>
      </form>
    </Sheet>
  );
}

function EditPlayer({ player, onClose }: { player: AdminPlayer; onClose: () => void }) {
  const { send, pending } = useAdmin();
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <Sheet key="excluir" title={`Excluir ${player.name}?`} onClose={onClose}>
        <p className="mb-5 text-lg">
          {player.name} não poderá mais entrar
          {player.cards.length > 0 && " e perde as cartelas desta rodada"}. O saldo de {money(player.balance)} deixa de
          valer, mas o histórico continua guardado.
        </p>
        <Button
          variant="danger"
          className="w-full"
          disabled={pending !== null}
          onClick={async () => {
            const reply = await send("excluir-jogador", { playerId: player.id });
            if (reply.ok) onClose();
          }}
        >
          Sim, excluir
        </Button>
      </Sheet>
    );
  }
  return (
    <Sheet key="editar" title={`Editar ${player.name}`} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name"));
          const reply = await send("renomear-jogador", { playerId: player.id, name });
          if (reply.ok) onClose();
        }}
      >
        <Field label="Nome" name="name" defaultValue={player.name} maxLength={40} autoComplete="off" required />
        <Button type="submit" variant="go" className="w-full" disabled={pending !== null}>
          Salvar nome
        </Button>
      </form>
      <Button variant="plain" className="mt-6 w-full text-i" onClick={() => setConfirming(true)}>
        Excluir jogador
      </Button>
    </Sheet>
  );
}
