import type { ActionReply } from "../lib/types.ts";
import { GameError } from "./game.server.ts";

const noStore = { "Cache-Control": "no-store" };

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: noStore });

export const unauthorized = () => json({ ok: false, message: "Entre de novo para continuar." }, 401);

/** Executa uma ação do jogo e responde com a mensagem e o estado já atualizado. */
export async function reply<S>(
  run: () => Promise<{ message: string; data?: unknown }>,
  readState: () => Promise<S>,
) {
  let result: ActionReply<S>;
  try {
    result = { ok: true, ...(await run()) };
  } catch (error) {
    if (!(error instanceof GameError)) {
      console.error(error);
      return json({ ok: false, message: "Algo deu errado. Tente de novo." }, 500);
    }
    result = { ok: false, message: error.message };
  }
  return json({ ...result, state: await readState() });
}
