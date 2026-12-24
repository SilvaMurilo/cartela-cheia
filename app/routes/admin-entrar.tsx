import { redirect } from "react-router";
import { LoginPage } from "~/components/login";
import { Field } from "~/components/ui";
import { isAdmin, loginAdmin } from "~/server/session.server";
import type { Route } from "./+types/admin-entrar";

export async function loader({ request }: Route.LoaderArgs) {
  if (await isAdmin(request)) throw redirect("/admin");
  return null;
}

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  const ok = await loginAdmin(String(form.get("usuario") ?? ""), String(form.get("senha") ?? ""));
  return ok ?? { error: "Usuário ou senha incorretos." };
}

export default function AdminEntrar({ actionData }: Route.ComponentProps) {
  return (
    <LoginPage
      title="Painel do organizador"
      error={actionData?.error}
      other={{ to: "/entrar", label: "Quero entrar para jogar" }}
    >
      <Field label="Usuário" name="usuario" autoComplete="username" autoCapitalize="none" required />
      <Field label="Senha" name="senha" type="password" autoComplete="current-password" required />
    </LoginPage>
  );
}
