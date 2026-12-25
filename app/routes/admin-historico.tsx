import { Link, useNavigate } from "react-router";
import { buttonClass } from "~/components/ui";
import { money, plural } from "~/lib/format";
import type { TransactionType } from "~/lib/types";
import {
  movements,
  playerTotals,
  roundHistory,
  roundNumbers,
  type Movement,
  type PlayerTotals,
  type RoundHistory,
} from "~/server/history.server";
import { requireAdmin } from "~/server/session.server";
import type { Route } from "./+types/admin-historico";

const VIEWS = [
  ["relatorio", "Relatório"],
  ["rodadas", "Rodadas"],
  ["extrato", "Extrato"],
] as const;

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);
  const params = new URL(request.url).searchParams;
  const cursor = Number(params.get("antes"));
  const before = Number.isInteger(cursor) && cursor > 0 && cursor < 2 ** 31 ? cursor : 2 ** 31 - 1;
  switch (params.get("ver")) {
    case "rodadas":
      return { view: "rodadas" as const, ...(await roundHistory(before)) };
    case "extrato":
      return { view: "extrato" as const, ...(await movements(before)) };
    default: {
      const rounds = await roundNumbers();
      const wanted = Number(params.get("rodada"));
      const round = rounds.includes(wanted) ? wanted : null;
      return { view: "relatorio" as const, players: await playerTotals(round), rounds, round, next: null };
    }
  }
}

export default function Historico({ loaderData }: Route.ComponentProps) {
  const { view, next } = loaderData;
  return (
    <div className="space-y-4">
      <h2 className="text-3xl">Histórico</h2>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 ring-2 ring-line">
        {VIEWS.map(([id, label]) => (
          <Link
            key={id}
            to={`?ver=${id}`}
            replace
            aria-current={view === id ? "page" : undefined}
            className={`grid min-h-12 place-items-center rounded-xl font-bold ${view === id ? "bg-b text-white" : ""}`}
          >
            {label}
          </Link>
        ))}
      </div>

      {loaderData.view === "relatorio" && (
        <Report players={loaderData.players} rounds={loaderData.rounds} round={loaderData.round} />
      )}
      {loaderData.view === "rodadas" && loaderData.rounds.map((r) => <Round key={r.number} round={r} />)}
      {loaderData.view === "extrato" && <Statement list={loaderData.list} />}

      {next && (
        <Link to={`?ver=${view}&antes=${next}`} className={buttonClass("plain", "w-full")}>
          Ver mais antigos
        </Link>
      )}
    </div>
  );
}

const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="rounded-2xl bg-white p-5 text-lg">{children}</p>
);

/** Quem gastou e quem ganhou quanto, no total ou em uma rodada. */
function Report({ players, rounds, round }: { players: PlayerTotals[]; rounds: number[]; round: number | null }) {
  const navigate = useNavigate();
  const spent = players.reduce((sum, p) => sum + p.spent, 0);
  const won = players.reduce((sum, p) => sum + p.won, 0);
  return (
    <>
      <label className="block text-lg font-bold">
        Período
        <select
          value={round ?? ""}
          onChange={(e) => navigate(`?ver=relatorio&rodada=${e.target.value}`, { replace: true })}
          className="mt-1 min-h-14 w-full rounded-2xl border-2 border-soft bg-white px-4 text-xl"
        >
          <option value="">Todas as rodadas</option>
          {rounds.map((n) => (
            <option key={n} value={n}>
              Rodada {n}
            </option>
          ))}
        </select>
      </label>
      {players.length === 0 ? (
        <Empty>{round ? "Ninguém jogou nesta rodada." : "Nenhum jogador cadastrado ainda."}</Empty>
      ) : (
        <>
          <section aria-label="Total de todos" className="rounded-3xl border-4 border-ink bg-white p-4">
            <h3 className="text-2xl">Total de todos</h3>
            <dl className="mt-1 grid grid-cols-2 gap-4">
              <Stat label="Gastaram" value={money(spent)} />
              <Stat label="Ganharam" value={money(won)} />
            </dl>
          </section>
          <ul className="grid gap-3 sm:grid-cols-2">
            {players.map((p) => (
              <PlayerReport key={p.id} player={p} showRounds={round === null} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function PlayerReport({ player: p, showRounds }: { player: PlayerTotals; showRounds: boolean }) {
  const result = p.won - p.spent;
  const tone = result > 0 ? "text-n" : result < 0 ? "text-i" : "";
  return (
    <li className="rounded-3xl border-2 border-line bg-white p-4">
      <h3 className="text-2xl wrap-anywhere">
        {p.name}
        {p.deleted && <span className="text-base font-normal text-soft"> (excluído)</span>}
      </h3>
      <p className="text-base text-soft">
        {plural(p.cards, "cartela", "cartelas")}
        {showRounds && ` em ${plural(p.rounds, "rodada", "rodadas")}`}
      </p>
      <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-2">
        <Stat label="Gastou" value={money(p.spent)} />
        <Stat label="Ganhou" value={money(p.won)} />
        <Stat
          label={result > 0 ? "Saiu ganhando" : result < 0 ? "Saiu perdendo" : "Resultado"}
          value={<span className={tone}>{money(Math.abs(result))}</span>}
        />
        {showRounds && <Stat label="Saldo atual" value={money(p.balance)} />}
      </dl>
    </li>
  );
}

const Stat = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <dt className="text-base text-soft">{label}</dt>
    <dd className="tabular text-xl font-bold">{value}</dd>
  </div>
);

function Round({ round }: { round: RoundHistory }) {
  return (
    <article className="space-y-3 rounded-3xl border-2 border-line bg-white p-4">
      <header>
        <h3 className="text-2xl">Rodada {round.number}</h3>
        <p className="text-base text-soft">
          {round.startedAt} {round.endedAt ? `até ${round.endedAt}` : "(em andamento)"}
        </p>
      </header>
      <div>
        <h4 className="font-bold">Cartelas compradas</h4>
        {round.cards.length === 0 && <p>Nenhuma</p>}
        <ul>
          {round.cards.map((c, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="wrap-anywhere">
                {c.name}: {plural(c.cards, "cartela", "cartelas")}
              </span>
              <span className="tabular shrink-0">{money(c.spent)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="font-bold">Ganhadores</h4>
        {round.wins.length === 0 && <p>Nenhum</p>}
        <ul>
          {round.wins.map((w, i) => (
            <li key={i} className="wrap-anywhere">
              {w.kind === "linha" ? "Linha" : "Cheia"}: {w.name}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="font-bold">Prêmios pagos</h4>
        {round.prizes.length === 0 && <p>Nenhum</p>}
        <ul>
          {round.prizes.map((p, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span className="wrap-anywhere">{p.name}</span>
              <strong className="tabular shrink-0 text-n">{money(p.amount)}</strong>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h4 className="font-bold">
          {round.draws.length ? `Números sorteados, na ordem (${round.draws.length})` : "Nenhum número sorteado"}
        </h4>
        <p className="tabular">{round.draws.join(", ")}</p>
      </div>
    </article>
  );
}

const TYPES: Record<TransactionType, string> = {
  saldo_inicial: "Saldo inicial",
  ajuste: "Ajuste",
  compra: "Compra",
  venda: "Venda de cartela",
  premio: "Prêmio",
};

function Statement({ list }: { list: Movement[] }) {
  if (!list.length) return <Empty>Nenhuma movimentação ainda.</Empty>;
  return (
    <ul className="divide-y-2 divide-line rounded-3xl border-2 border-line bg-white px-4">
      {list.map((m) => (
        <li key={m.id} className="flex items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="font-bold wrap-anywhere">
              {m.name}: {TYPES[m.type]}
            </p>
            <p className="text-base text-soft">
              Rodada {m.round}, {m.at}
            </p>
          </div>
          <strong className={`tabular shrink-0 text-lg ${m.amount < 0 ? "text-i" : "text-n"}`}>
            {m.amount > 0 && "+"}
            {money(m.amount)}
          </strong>
        </li>
      ))}
    </ul>
  );
}
