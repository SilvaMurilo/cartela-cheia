import { json, reply, unauthorized } from "~/server/api.server";
import { getPlayerState } from "~/server/game.server";
import { play } from "~/server/play.server";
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
    () => play(id, form),
    () => getPlayerState(id),
  );
}
