import { useState } from "react";
import { Link, NavLink, Outlet, useOutletContext } from "react-router";
import { BalanceSheet } from "~/components/admin-sheets";
import { Celebration, useNewBingo } from "~/components/bingo";
import { Bunting, Offline, Toast } from "~/components/ui";
import { money } from "~/lib/format";
import type { AdminState } from "~/lib/types";
import { useLive, type Live } from "~/lib/use-live";
import { getAdminState } from "~/server/game.server";
import { requireAdmin } from "~/server/session.server";
import type { Route } from "./+types/admin";

export async function loader({ request }: Route.LoaderArgs) {
  await requireAdmin(request);
  return getAdminState();
}

export const shouldRevalidate = () => false;

export const useAdmin = () => useOutletContext<Live<AdminState>>();

const TABS = [
  { to: "/admin", label: "Sorteio", icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" },
  { to: "/admin/jogadores", label: "Jogadores", icon: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9c0-4 3-6 7-6s7 2 7 6M16 4a4 4 0 0 1 0 7m3 3c2 1 3 3 3 6" },
  { to: "/admin/historico", label: "Histórico", icon: "M12 7v5l3 3M4 12a8 8 0 1 0 3-6L4 8m0-5v5h5" },
  { to: "/admin/ajustes", label: "Ajustes", icon: "M4 7h9m4 0h3M4 17h3m4 0h9M15 5v4M9 15v4" },
];

export default function Admin({ loaderData }: Route.ComponentProps) {
  const live = useLive<AdminState>("/api/admin", "/admin/entrar", loaderData);
  const { state, online, notice } = live;
  const host = state.players.find((p) => p.isHost);
  const [adjusting, setAdjusting] = useState(false);
  const bingos = state.wins.filter((w) => w.kind === "cheia");
  const [celebrating, stopCelebrating] = useNewBingo(bingos.map((w) => String(w.id)));

  return (
    <div className="min-h-dvh">
      <Toast notice={notice} />
      {celebrating && bingos.length > 0 && (
        <Celebration title={[...new Set(bingos.map((w) => w.name))].join(", ")} onClose={stopCelebrating} />
      )}
      <header className="bg-sun pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-2">
          <div>
            <h1 className="text-2xl leading-tight">Cartela Cheia</h1>
            <p className="text-lg leading-tight font-bold">Rodada {state.round.number}</p>
          </div>
          {host ? (
            <button
              type="button"
              className="min-h-12 shrink-0 rounded-2xl border-2 border-ink bg-white px-4 py-1 text-right"
              onClick={() => setAdjusting(true)}
            >
              <span className="block text-base leading-tight">Meu saldo</span>
              <strong className="tabular block text-xl leading-tight">{money(host.balance)}</strong>
            </button>
          ) : (
            <Link
              to="/admin#jogar"
              className="grid min-h-12 shrink-0 place-items-center rounded-2xl border-2 border-ink bg-white px-4 text-lg font-bold"
            >
              Jogar também
            </Link>
          )}
        </div>
        <Offline online={online} />
      </header>
      {adjusting && host && <BalanceSheet player={host} live={live} onClose={() => setAdjusting(false)} />}
      <Bunting />
      <main className="mx-auto max-w-4xl px-4 pt-4 pb-32">
        <Outlet context={live} />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-line bg-white pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto grid h-17 max-w-4xl grid-cols-4">
          {TABS.map(({ to, label, icon }) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `flex flex-col items-center justify-center text-[0.9rem] font-bold ${isActive ? "bg-gold text-ink" : "text-soft"}`
              }
            >
              <svg aria-hidden viewBox="0 0 24 24" className="size-6 fill-none stroke-current stroke-[2.2]" strokeLinecap="round" strokeLinejoin="round">
                <path d={icon} />
              </svg>
              {label === "Sorteio" && state.claims.length > 0 ? `Avisos (${state.claims.length})` : label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
