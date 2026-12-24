import { Link } from "react-router";
import { buttonClass } from "~/components/ui";
import { money, plural } from "~/lib/format";
import type { TransactionType } from "~/lib/types";
import {
  movements,
  playerTotals,
  roundHistory,
  type Movement,
  type PlayerTotals,
  type RoundHistory,
} from "~/server/history.server";
import { requireAdmin } from "~/server/session.server";
import type { Route } from "./+types/admin-historico";

const VIEWS = [
  ["jogadores", "Jogadores"],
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
    default:
      return { view: "jogadores" as const, players: await playerTotals(), next: null };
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

      {loaderData.view === "jogadores" && <Totals players={loaderData.players} />}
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

function Totals({ players }: { players: PlayerTotals[] }) {
  if (!players.length) return <Empty>Nenhum jogador cadastrado ainda.</Empty>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {players.map((p) => (
        <li key={p.id} className="rounded-3xl border-2 border-line bg-white p-4">
          <h3 className="text-2xl wrap-anywhere">
            {p.name}
            {p.deleted && <span className="text-base font-normal text-soft"> (excluído)</span>}
          </h3>
          <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-2">
            <Stat label="Rodadas jogadas" value={p.rounds} />
            <Stat label="Cartelas compradas" value={p.cards} />
            <Stat label="Total gasto" value={money(p.spent)} />
            <Stat label="Total ganho" value={money(p.won)} />
          </dl>
        </li>
      ))}
    </ul>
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
