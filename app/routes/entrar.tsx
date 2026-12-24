import { redirect } from "react-router";
import { LoginPage } from "~/components/login";
import { Field } from "~/components/ui";
import { getPlayerState } from "~/server/game.server";
import { getPlayerId, loginPlayer } from "~/server/session.server";
import type { Route } from "./+types/entrar";

export async function loader({ request }: Route.LoaderArgs) {
  const id = await getPlayerId(request);
  if (id && (await getPlayerState(id))) throw redirect("/jogar");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const name = String(form.get("nome") ?? "");
  const ok = await loginPlayer(name, String(form.get("senha") ?? ""));
  return ok ?? { error: "Nome ou senha incorretos. Confira com quem organiza o bingo." };
}

export default function Entrar({ actionData }: Route.ComponentProps) {
  return (
    <LoginPage
      title="Entrar para jogar"
      error={actionData?.error}
      other={{ to: "/admin/entrar", label: "Sou o organizador" }}
    >
      <Field label="Seu nome" name="nome" autoComplete="username" required maxLength={60} />
      <Field label="Senha" name="senha" type="password" inputMode="numeric" autoComplete="current-password" required />
    </LoginPage>
  );
}
