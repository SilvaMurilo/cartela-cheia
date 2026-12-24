import { plural } from "~/lib/format";
import { json, reply, unauthorized } from "~/server/api.server";
import { buyCards, GameError, getPlayerState } from "~/server/game.server";
import { getPlayerId } from "~/server/session.server";
import type { Route } from "./+types/api-jogar";

export async function loader({ request }: Route.LoaderArgs) {
  const id = await getPlayerId(request);
  const state = id && (await getPlayerState(id));
  return state ? json(state) : unauthorized();
}

export async function action({ request }: Route.ActionArgs) {
  const id = await getPlayerId(request);
  if (!id || !(await getPlayerState(id))) return unauthorized();
  const form = await request.formData();
  return reply(
    async () => {
      if (form.get("intent") !== "comprar") throw new GameError("Ação desconhecida.");
      const quantity = Number(form.get("quantity"));
      await buyCards(id, {
        quantity,
        price: Number(form.get("price")),
        roundId: Number(form.get("roundId")),
      });
      return { message: `${plural(quantity, "cartela comprada", "cartelas compradas")}. Boa sorte!` };
    },
    () => getPlayerState(id),
  );
}
